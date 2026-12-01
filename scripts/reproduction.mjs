// Writes docs/REPRODUCTION.md from docs/demo-run.json (written by scripts/demo.mjs) and, if it is for the same
// contract, docs/ui-test.json (the MetaMask test, written by hand).
//   node scripts/reproduction.mjs
import { existsSync, readFileSync, writeFileSync } from "fs";

const run = JSON.parse(readFileSync(new URL("../docs/demo-run.json", import.meta.url), "utf8"));
if (run.started || !run.steps["books: end"]) throw new Error("the demo has not finished");

const EXPLORER = "https://explorer-studio.genlayer.com";
const gen = (wei) => (Number(wei) / 1e18).toLocaleString("en-US", { maximumFractionDigits: 4 });
const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ");
const percent = (n) => `${(n / 10).toFixed(1)}%`;
const table = (head, rows) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");

const checks = Object.entries(run.steps)
  .filter(([name, v]) => / check \d(, try \d)?$|^check it against/.test(name) && typeof v === "string")
  .map(([name, v]) => {
    const r = JSON.parse(v);
    return [name, r.state === "ok" ? r.verdict : `not read: ${r.state}`, r.state === "ok" ? percent(r.score) : ""];
  });

const rulings = Object.entries(run.steps)
  .filter(([name]) => name.endsWith(": ruling"))
  .map(([name, d]) => {
    const { verdict, scores, readings } = d.ruling;
    const side = (i) => `“${readings[i].trim()}” (old ${percent(scores[i * 2])}, new ${percent(scores[i * 2 + 1])})`;
    return [name.replace(": ruling", ""), d.old, d.new, side(0), side(1), verdict];
  });

const seconds = Object.entries(run.steps).filter(([name]) => name.startsWith("second reading of £280")).map(([name, v]) => [name, `\`${v}\``]);
const WHY = { not_seen: "the model did not show that it saw the image", undetermined: "the validators did not agree" };
const unread = Object.entries(run.steps).flatMap(([name, v]) => {
  const state = typeof v === "string" && v.startsWith("{") ? JSON.parse(v).state : "";
  return WHY[state] ? [[name, WHY[state]]] : [];
});

const books = run.books.map((b) => [b.label, gen(b.held), gen(b.owed), gen(b.balance), b.ok ? "match" : "MISMATCH"]);
const log = run.log.map((r) => [
  r.who, `\`${r.call}\``, r.value === "0" ? "" : r.value, r.exec, r.refused ? `refused: ${r.refused}` : r.returned, `[${r.hash.slice(0, 10)}…](${EXPLORER}/tx/${r.hash})`,
]);

const uiFile = new URL("../docs/ui-test.json", import.meta.url);
const ui = existsSync(uiFile) ? JSON.parse(readFileSync(uiFile, "utf8")) : null;
const uiTest = ui?.contract === run.contract
  ? `
## MetaMask test

${ui.note} Wallet: [\`${ui.wallet}\`](${EXPLORER}/address/${ui.wallet}).

${table(["Call", "GEN sent", "Result", "Transaction"], ui.steps.map(([call, value, result, hash]) => [`\`${call}\``, value, result, `[${hash.slice(0, 10)}…](${EXPLORER}/tx/${hash})`]))}
`
  : "";

writeFileSync(
  new URL("../docs/REPRODUCTION.md", import.meta.url),
  `# Live run

Run by \`scripts/demo.mjs\` on GenLayer Studio, with throwaway accounts and test GEN. Contract:
[\`${run.contract}\`](${EXPLORER}/address/${run.contract}). To compare its code with this repository:
\`node scripts/verify-code.mjs ${run.contract}\`. The run comes from [\`demo-run.json\`](demo-run.json), and every
transaction the script recorded is listed below. Long arguments and readings are cut short.

The £280 error was planted. The £25 attack repeats a misreading a leader's model made in an earlier test, which used one
reading per ruling.

## Page checks

${table(["Check", "Verdict", "Words matched"], checks)}

## Dispute rulings

The readings are those of the model that led the round. A side wins only if its narrow and wide readings agree.

${table(["Try", "Text says (old)", "Claim (new)", "Narrow cut-out", "Wide cut-out", "Ruling"], rulings)}

Each call that asked for the second reading of the £280 correction, and its result:

${table(["Call", "Result"], seconds)}

## Readings that changed nothing

${unread.length ? table(["Call", "Why"], unread) : "None."}

## Books

The contract's balance must equal held plus owed. Amounts are in GEN.

${table(["After", "Held", "Owed", "Contract balance", "Check"], books)}

## Transactions

${table(["Who", "Call", "GEN sent", "Execution", "Result", "Transaction"], log)}
${uiTest}`
);
console.log(`wrote docs/REPRODUCTION.md: ${checks.length} checks, ${rulings.length} rulings, ${books.length} book checks, ${log.length} transactions`);
