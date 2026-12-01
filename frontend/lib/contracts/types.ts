/** Records as PageScribe's views return them (JSON; GEN amounts are atto-GEN strings), and display helpers. */

export type PageState = "open" | "taken" | "held" | "done" | "removed";
export type DisputeState = "pending" | "upheld" | "dismissed" | "no_ruling";
export type Box = [number, number, number, number];

export interface Job {
  id: string;
  client: string;
  title: string;
  pay: string;
  stake: string;
  fix: string;
  work_minutes: number;
  dispute_minutes: number;
  contest_minutes: number;
  closed: string;
  n_pages: number;
  n_done: number;
  created_at: string;
}

export interface PageSummary {
  id: string;
  job_id: string;
  number: number;
  label: string;
  state: PageState;
  hold: string;
  transcriber: string;
  work_until: string;
  has_text: boolean;
  checks: number;
  verdict: "" | "PASS" | "FAIL" | "UNCLEAR";
  score: number;
  dispute_until: string;
  pending: string;
  n_fixes: number;
  n_disputes: number;
  paid: string;
  done_at: string;
}

export interface Page extends PageSummary {
  url: string;
  sha256: string;
  text: string;
  was_unclear: boolean;
  n_takes: number;
}

/** Two readings (narrow cut-out, wide cut-out); scores are [old, new, old, new] in thousandths. */
export interface LineReading {
  verdict: "OLD" | "NEW" | "UNCLEAR";
  scores: number[];
  readings: string[];
  cutout: string;
  box?: Box;
}

export interface Dispute {
  id: string;
  page_id: string;
  challenger: string;
  box: Box;
  old: string;
  new: string;
  stake: string;
  state: DisputeState;
  contest_until: string;
  ruling: LineReading;
  second: LineReading | null;
  at: string;
}

export interface Totals {
  jobs: number;
  pages: number;
  disputes: number;
  held: string;
  owed: string;
  withdrawn: string;
}

/** Most items a list view returns in one call. */
export const LIST_LIMIT = 25;
export const MAX_CHECKS = 5;
const GRACE_MS = 1440 * 60_000;

export function wei(v: string | number | bigint | undefined): bigint {
  try {
    return BigInt(v ?? 0);
  } catch {
    return 0n;
  }
}

export function formatGen(v: string | bigint | undefined, digits = 4): string {
  return (Number(wei(v)) / 1e18).toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function parseGen(input: string): bigint | null {
  const t = input.trim();
  if (!/^\d{1,6}(\.\d{1,18})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return BigInt(whole) * 10n ** 18n + BigInt(frac.padEnd(18, "0"));
}

export const sameAddress = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Contract times are UTC without a zone. */
export const at = (iso: string) => Date.parse(`${iso}Z`);

export function formatTime(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

export function formatMinutes(n: number): string {
  if (n % 1440 === 0) return `${n / 1440} day${n === 1440 ? "" : "s"}`;
  if (n % 60 === 0) return `${n / 60} hour${n === 60 ? "" : "s"}`;
  return `${n} minutes`;
}

export function timeLeft(iso: string, now: number): string {
  const min = Math.ceil((at(iso) - now) / 60_000);
  if (min <= 0) return "over";
  if (min < 60) return `${min} min left`;
  if (min < 2880) return `${Math.floor(min / 60)} h ${min % 60} min left`;
  return `${Math.floor(min / 1440)} days left`;
}

export const percent = (score: number) => `${(score / 10).toFixed(1)}%`;

export type Action = "take" | "submit" | "check" | "release" | "finalize" | "dispute" | "remove";

/** What `who` can do with a page now. The contract decides; this only hides buttons it would refuse. */
export function actionsFor(page: Page, job: Job, who: string | null | undefined, now: number): Set<Action> {
  const out = new Set<Action>();
  if (!who) return out;
  const isClient = sameAddress(who, job.client);
  const isScribe = page.state !== "open" && sameAddress(who, page.transcriber);
  if (page.state === "open") {
    if (isClient) out.add("remove");
    else if (!job.closed) out.add("take");
  } else if (page.state === "taken") {
    const working = now < at(page.work_until);
    const left = page.checks < MAX_CHECKS;
    if (working && isScribe && left) {
      out.add("submit");
      if (page.has_text && page.verdict !== "FAIL") out.add("check");
    }
    if (!working && page.has_text && !page.verdict && left) out.add("check");
    const unchecked = page.has_text && !page.verdict && left;
    if (working ? isScribe && !left : !unchecked || now >= at(page.work_until) + GRACE_MS) out.add("release");
  } else if (page.state === "held" && !page.pending) {
    // Once the window is over anyone can pay the page out, but until someone does it still takes disputes.
    if (!isScribe) out.add("dispute");
    if (now >= at(page.dispute_until)) out.add("finalize");
  }
  return out;
}

/** Why a reading did not happen. Nothing changed and nothing was charged beyond the network fee. */
export function readingProblem(state: string): string {
  const text: Record<string, string> = {
    not_seen: "the model did not show that it saw the scan (some calls miss the image), so its answer did not count",
    unreachable: "validators could not reach the scan's address",
    different_file: "that address serves a different file than the pinned scan",
    not_a_png: "the pinned file is not a PNG of up to 4 MB",
    not_plain_grey: "the pinned file is not a plain 8-bit grey PNG",
    not_plain_rows: "the pinned PNG uses row filters or has extra data",
    too_large: "the pinned scan has more than 4 million pixels",
    corrupt: "the pinned file is damaged",
    box_outside_page: "the box reaches outside the page",
    box_too_tall: "the box is taller than 30% of the page",
  };
  if (text[state]) return text[state];
  const http = /^http_(\d+)$/.exec(state);
  return http ? `the scan's address answered HTTP ${http[1]}` : `the scan could not be read (${state})`;
}

export const PAGE_STATE: Record<PageState, { label: string; tone: "open" | "busy" | "good" | "muted" }> = {
  open: { label: "Open", tone: "open" },
  taken: { label: "Reserved", tone: "busy" },
  held: { label: "Passed", tone: "good" },
  done: { label: "Paid out", tone: "muted" },
  removed: { label: "Removed", tone: "muted" },
};

export const DISPUTE_STATE: Record<DisputeState, string> = {
  pending: "Correction won the first reading; the transcriber may ask for a second one",
  upheld: "Text corrected",
  dismissed: "Dismissed: the text was right, the stake went to the transcriber",
  no_ruling: "No ruling: the readings did not settle it, nothing moved",
};
