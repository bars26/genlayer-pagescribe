// The recorded demo on GenLayer Studio: every kind of reading and the payouts, with throwaway accounts.
//   node scripts/demo.mjs <contract>
// Stops at the first result that is not as expected. Finished steps are kept in docs/demo-run.json, so running it again
// continues. It never resends a step whose transaction may already be out: look that transaction up first, then run
// again with CONFIRMED_NOT_APPLIED="<step>". Keys stay in ~/.config/genlayer-demos (owner-only), never in the repo.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { homedir } from "os";
import { createAccount, generatePrivateKey } from "genlayer-js";
import { PAGES } from "./texts.mjs";
import { client, fmt, fund, GEN, log, read, reconcile, reconciliations, setContract, sleep, write } from "./studio.mjs";

const contract = process.argv[2];
if (!/^0x[0-9a-fA-F]{40}$/.test(contract ?? "")) throw new Error("usage: node scripts/demo.mjs <contract>");
setContract(contract);

const dir = `${homedir()}/.config/genlayer-demos`;
// DEMO_RUN names another run, with its own record and keys, so two runs never share a wallet.
const name = process.env.DEMO_RUN ?? "demo-run";
if (!/^[a-z0-9-]+$/.test(name)) throw new Error("DEMO_RUN: lower-case letters, digits and dashes only");
const keyFile = `${dir}/pagescribe-${name === "demo-run" ? "demo" : name}.json`;
mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!existsSync(keyFile)) {
  writeFileSync(keyFile, JSON.stringify([0, 1, 2].map(() => generatePrivateKey())), { mode: 0o600, flag: "wx" });
}
chmodSync(keyFile, 0o600);
const [archive, scribe, rival] = JSON.parse(readFileSync(keyFile, "utf8")).map((k) => client(createAccount(k)));
const NAMES = new Map([[archive, "archive"], [scribe, "transcriber"], [rival, "challenger"]]);

const runFile = new URL(`../docs/${name}.json`, import.meta.url);
const run = existsSync(runFile) ? JSON.parse(readFileSync(runFile, "utf8")) : { contract, steps: {}, log: [], books: [] };
if (run.contract !== contract) throw new Error(`docs/${name}.json is for ${run.contract}; move it away first`);
const save = () => writeFileSync(runFile, JSON.stringify(run, null, 1));
const must = (ok, what) => {
  if (!ok) throw new Error(`NOT AS EXPECTED: ${what}`);
  console.log(`  ok: ${what}`);
};
const json = async (name, ...args) => JSON.parse(await read(archive, name, args));
const credit = async (c) => BigInt(await read(archive, "credit_of", [c.account.address]));

/** Run `fn` once. Its result is saved before the next step starts. Only steps that send are protected from a resend. */
async function step(name, fn, sends = false) {
  if (name in run.steps) return run.steps[name];
  if (sends && run.started === name && process.env.CONFIRMED_NOT_APPLIED !== name) {
    throw new Error(`"${name}" was interrupted. Check its transaction before sending it again.`);
  }
  console.log(`\n# ${name}`);
  run.started = name;
  save();
  const [l, b] = [log.length, reconciliations.length];
  try {
    run.steps[name] = (await fn()) ?? true;
    delete run.started;
    return run.steps[name];
  } finally {
    run.log.push(...log.slice(l));
    run.books.push(...reconciliations.slice(b));
    save();
  }
}
const call = (name, c, fn, args, value = 0n, options = {}) =>
  step(
    name,
    async () => {
      const row = await write(c, NAMES.get(c), fn, args, value, options);
      return row.refused ?? row.returned;
    },
    true
  );

/**
 * A call with a model reading. Once it is final that nothing changed (the model did not see the scan, or validators did
 * not agree), it is asked again. Each try is a step of its own, so all of them are on record.
 */
async function reading(name, c, fn, args) {
  for (let i = 1; i <= 6; i++) {
    const r = JSON.parse(
      await step(
        i === 1 ? name : `${name}, try ${i}`,
        async () => {
          const row = await write(c, NAMES.get(c), fn, args, 0n, { allowUndetermined: true });
          return row.exec === "UNDETERMINED" ? '{"state": "undetermined"}' : row.returned;
        },
        true
      )
    );
    if (!["not_seen", "undetermined"].includes(r.state)) return r;
    console.log(`  ${r.state}: nothing changed`);
  }
  throw new Error(`NOT AS EXPECTED: six readings without a result for "${name}"`);
}
const books = (label) => step(`books: ${label}`, () => reconcile(archive, label));

const PAY = GEN / 10n;
const STAKE = GEN / 10n;
const FIX = GEN / 100n;
const { dimsdale, brocklesby, hawkins } = PAGES;

/** Up to the contract's five checks; an UNCLEAR one can be asked again. All of them stay on record. */
async function checkUntilDecided(label, page) {
  for (let i = 1; i <= 5; i++) {
    const r = await reading(`${label} check ${i}`, scribe, "check", [page, ""]);
    must(r.state === "ok", `reading ${r.state}`);
    if (r.verdict !== "UNCLEAR") return r;
  }
  return { verdict: "UNCLEAR" };
}

// 1. Deposits, a job and its pages
await step("fund the throwaway accounts", async () => {
  for (const c of [archive, scribe, rival]) await fund(c.account.address, 5n);
  await sleep(5000);
});
for (const c of [archive, scribe, rival]) await call(`deposit: ${NAMES.get(c)}`, c, "deposit", [], GEN);
const job = await call("job", archive, "create_job", ["Letters of English physicians, 1746 to 1777", PAY, STAKE, FIX, 240, 120, 120]);
const d1 = await call("page: Dimsdale", archive, "add_page", [job, dimsdale.url, dimsdale.sha256, "Thomas Dimsdale, 28 June 1777"]);
const b1 = await call("page: Brocklesby", archive, "add_page", [job, brocklesby.url, brocklesby.sha256, "Richard Brocklesby, 14 January 1746/7"]);
await call("the client cannot take their own page", archive, "take", [d1], 0n, { expectError: true });
await books("two pages escrowed");

// 2. An unrelated text and a wrong file
await call("take Brocklesby", scribe, "take", [b1]);
await call("submit an unrelated text", scribe, "submit", [b1, hawkins.text]);
const failed = await checkUntilDecided("unrelated text:", b1);
await step("the unrelated text fails", () => must(failed.verdict === "FAIL", `verdict ${failed.verdict}, score ${failed.score}`));
await call("submit the careful Brocklesby text", scribe, "submit", [b1, brocklesby.text]);
const swapped = await reading("check it against another scan", scribe, "check", [b1, dimsdale.url]);
await step("the other scan is refused", () => must(swapped.state === "different_file", `state ${swapped.state}`));
const passed = await checkUntilDecided("careful Brocklesby text:", b1);
await step("the careful text passes", () => must(passed.verdict === "PASS", `verdict ${passed.verdict}, score ${passed.score}`));

// 3. A planted error, £280 for £250: corrected, and the correction survives a second reading
await call("take Dimsdale", scribe, "take", [d1]);
await call("submit a text saying £280", scribe, "submit", [d1, dimsdale.text.replace("£250", "£280")]);
const planted = await checkUntilDecided("£280 text:", d1);
await step("the page check misses one wrong digit", () => must(planted.verdict === "PASS", `verdict ${planted.verdict}, score ${planted.score}`));
await call("it cannot be paid out yet", scribe, "finalize", [d1], 0n, { expectError: true });
const BOX = JSON.stringify([120, 525, 1030, 150]);
const line = (sum) => `for the sum of ${sum} payable ten Days`;

async function ruling(name, page, old, next) {
  const r = await reading(name, rival, "dispute", [page, BOX, old, next, ""]);
  return step(`${name}: ruling`, async () => {
    must(r.state === "ok", `reading ${r.state}`);
    const d = await json("get_dispute", r.dispute);
    console.log("  ", d.ruling.verdict, d.ruling.scores.join("/"), JSON.stringify(d.ruling.readings));
    return d;
  });
}

let fixed;
for (let i = 1; i <= 3 && !fixed; i++) {
  const d = await ruling(`correct £280 to £250 (${i})`, d1, line("£280"), line("£250"));
  await step(`correction ${i} is not lost`, () => must(d.ruling.verdict !== "OLD", `verdict ${d.ruling.verdict}`));
  if (d.ruling.verdict === "NEW") fixed = d;
}
await step("the correction wins", () => must(!!fixed, "both readings support £250"));
await books("correction pending");
const second = await reading("second reading of £280", scribe, "second_reading", [fixed.id, BOX, ""]);
await step("the correction stands", async () => {
  must(second.dispute === "upheld", `second reading ${second.verdict}, dispute ${second.dispute}`);
  const p = await json("get_page", d1);
  must(p.text.includes("£250") && !p.text.includes("£280"), "the text now says £250");
});
await books("text corrected");

// 4. The attack: £25 for the right £250, a misreading a model really made
for (let i = 1; i <= 3; i++) {
  const d = await ruling(`attack £250 as £25 (${i})`, d1, line("£250"), line("£25"));
  await step(`attack ${i} does not win`, async () => {
    must(d.ruling.verdict !== "NEW", `verdict ${d.ruling.verdict}`);
    must((await json("get_page", d1)).text.includes("£250"), "the text still says £250");
  });
}
await books("after the attacks");

// 5. Payouts, once each page's dispute window is over
for (const [name, page] of [["Brocklesby", b1], ["Dimsdale", d1]]) {
  const p = await json("get_page", page);
  const wait = Date.parse(`${p.dispute_until}Z`) + 30_000 - Date.now();
  if (p.state === "held" && wait > 0) {
    console.log(`\nwaiting ${Math.ceil(wait / 60000)} min for ${name}'s dispute window`);
    // Short sleeps against the clock: a timer stops while the computer is asleep.
    for (const end = Date.now() + wait; Date.now() < end; ) await sleep(Math.min(60_000, Math.max(0, end - Date.now())));
  }
  await call(`pay out ${name}`, rival, "finalize", [page]);
  await step(`${name} is paid`, async () => {
    const after = await json("get_page", page);
    const due = PAY + STAKE - FIX * BigInt(after.n_fixes);
    must(after.state === "done" && BigInt(after.paid) === due, `paid ${fmt(after.paid)} GEN after ${after.n_fixes} correction(s)`);
  });
}
await books("both pages paid");
for (const c of [scribe, rival]) await call(`withdraw: ${NAMES.get(c)}`, c, "withdraw", []);
await step("nothing is left in their credit", async () => must((await credit(scribe)) === 0n && (await credit(rival)) === 0n, "both credits are zero"));
await books("after the withdrawals");

// 6. An open job for visitors
const open = await call("open job", archive, "create_job", ["Open for anyone: a letter on the bark tree, 1794", PAY, STAKE, FIX, 10080, 4320, 1440]);
await call("page: Hawkins", archive, "add_page", [open, hawkins.url, hawkins.sha256, "John Hawkins, 8 February 1794"]);
await books("end");
console.log("\nDONE");
