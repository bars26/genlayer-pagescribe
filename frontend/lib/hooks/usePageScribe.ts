"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import PageScribe, { type JobInput, type TxProgress, type TxResult } from "../contracts/PageScribe";
import { readJobs, readPage, readPages, type JobsView, type PagesView, type PageView, type ReadFn } from "../contracts/read";
import { formatGen, formatTime, percent, readingProblem, type Box } from "../contracts/types";
import { isOnGenLayerNetwork, switchToGenLayerNetwork } from "../genlayer/client";
import { useWallet } from "../genlayer/wallet";
import { currentNetwork, hasContract } from "../network";
import { TxError, classifyError } from "../utils/errors";
import { error, success } from "../utils/toast";
import { startTx, updateTx, type TxKind } from "./useTxLog";

export function usePageScribe(): PageScribe | null {
  const { address } = useWallet();
  return useMemo(() => (hasContract() ? new PageScribe(currentNetwork(), address) : null), [address]);
}

// --- reads -----------------------------------------------------------------------------------------------------

/** For a minute after a write, read the contract directly: the cached route may still show the state before it. */
let directUntil = 0;

async function viaRoute<T>(params: Record<string, string>): Promise<T> {
  const res = await fetch(`/api/registry?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(60_000) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
  return body as T;
}

function useView<T>(key: unknown[], params: Record<string, string> | null, direct: (read: ReadFn) => Promise<T>) {
  const contract = usePageScribe();
  return useQuery<T, Error>({
    queryKey: ["view", ...key],
    enabled: !!params && !!contract,
    queryFn: async () => {
      if (Date.now() >= directUntil) {
        try {
          return await viaRoute<T>(params!);
        } catch {
          // The server's own budget may be used up; try with this browser's.
        }
      }
      return direct(contract!.read);
    },
    staleTime: 20_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export const useJobs = (start: number) => useView<JobsView>(["jobs", start], { start: String(start) }, (read) => readJobs(read, start));

export const useJobPages = (jobId: string | null, start: number) =>
  useView<PagesView>(["pages", jobId, start], jobId ? { job: jobId, start: String(start) } : null, (read) => readPages(read, jobId!, start));

export const usePage = (pageId: string | null, start: number) =>
  useView<PageView>(["page", pageId, start], pageId ? { page: pageId, start: String(start) } : null, (read) => readPage(read, pageId!, start));

export function useCredit() {
  const contract = usePageScribe();
  const { address } = useWallet();
  return useQuery({
    queryKey: ["credit", address],
    enabled: !!contract && !!address,
    queryFn: () => contract!.creditOf(address!),
    staleTime: 20_000,
    retry: false,
  });
}

// --- writes ----------------------------------------------------------------------------------------------------

export type WriteVars =
  | { kind: "create_job"; input: JobInput }
  | { kind: "add_page"; jobId: string; pay: bigint; url: string; sha256: string; label: string }
  | { kind: "close_job"; jobId: string }
  | { kind: "take"; pageId: string; stake: bigint }
  | { kind: "submit"; pageId: string; text: string }
  | { kind: "check"; pageId: string; mirror: string }
  | { kind: "remove_page" | "release" | "finalize"; pageId: string }
  | { kind: "dispute"; pageId: string; box: Box; old: string; next: string; mirror: string }
  | { kind: "second_reading"; disputeId: string; fix: bigint; box: Box; mirror: string }
  | { kind: "settle"; disputeId: string }
  | { kind: "withdraw" };

export const WRITE_LABEL: Record<TxKind, string> = {
  create_job: "Create a job",
  add_page: "Add a page",
  remove_page: "Remove the page",
  close_job: "Close the job",
  take: "Reserve the page",
  submit: "Submit the text",
  check: "Check the text",
  release: "Release the page",
  finalize: "Pay out the page",
  dispute: "Dispute a fragment",
  second_reading: "Ask for a second reading",
  settle: "Apply the correction",
  withdraw: "Withdraw your GEN",
};

type Reading = { state: string; verdict?: string; score?: number; dispute?: string };

/** The outcome of a reading. A scan that could not be read is ACCEPTED by consensus but changes nothing: say so. */
function reading(result: TxResult): Reading {
  let out: Reading | null = null;
  try {
    out = typeof result.returned === "string" ? JSON.parse(result.returned) : (result.returned as Reading);
  } catch {
    // handled below
  }
  if (out?.state === "ok") return out;
  if (out?.state) {
    throw new TxError({
      kind: "accepted_no_effect",
      phase: "verify",
      txHash: result.txHash,
      message: `Nothing changed: ${readingProblem(out.state)}.`,
      hint:
        out.state === "not_seen"
          ? "No stake was taken and no page check or second reading was used. You can send it again."
          : "No stake was taken and no page check or second reading was used. Fix the cause, or give another address that serves the same file.",
      detail: JSON.stringify(out),
    });
  }
  throw new TxError({
    kind: "accepted_no_effect",
    phase: "verify",
    txHash: result.txHash,
    message: "The transaction finished, but its result could not be read here.",
    hint: "Refresh the page to see what changed before you send anything again.",
    detail: String(result.returned),
  });
}

const CHECK_NOTE: Record<string, string> = {
  PASS: "passed. It is now open to disputes.",
  FAIL: "failed. Submit a better text before the next check.",
  UNCLEAR: "was unclear. You can check again or improve the text; your stake is safe.",
};

export function useWrite() {
  const contract = usePageScribe();
  const { address } = useWallet();
  const qc = useQueryClient();
  const [pending, setPending] = useState<TxKind | null>(null);

  const mutation = useMutation({
    mutationFn: async (vars: WriteVars) => {
      const target = "disputeId" in vars ? vars.disputeId : "pageId" in vars ? vars.pageId : "jobId" in vars ? vars.jobId : "";
      const logId = startTx(vars.kind, target);
      setPending(vars.kind);
      const on = (p: TxProgress) =>
        updateTx(logId, {
          state: p.step === "awaiting_wallet" ? "awaiting_wallet" : "confirming",
          txHash: p.txHash,
          progress: p.message,
        });
      try {
        if (!contract) throw new TxError({ kind: "unknown", phase: "send", message: "The contract address is not configured." });
        if (!address) throw new TxError({ kind: "wallet_missing", phase: "send", message: "No wallet is connected." });
        if (!(await isOnGenLayerNetwork())) {
          try {
            await switchToGenLayerNetwork();
          } catch (err) {
            throw classifyError(err, "send");
          }
        }
        /** Pay and stakes come from deposited credit, so deposit what is missing in a transaction of its own first. */
        const topUp = async (needed: bigint) => {
          const credit = await contract.creditOf(address);
          if (credit >= needed) return;
          const missing = needed - credit;
          await contract.deposit(missing, (p) => on({ ...p, message: `Step 1 of 2, deposit ${formatGen(missing)} GEN: ${p.message ?? ""}` }));
          updateTx(logId, { txHash: undefined, progress: "Step 2 of 2: preparing the transaction." });
        };
        let result: TxResult;
        let note = "Done.";
        switch (vars.kind) {
          case "create_job":
            result = await contract.createJob(vars.input, on);
            note = `${String(result.returned ?? "The job")} is open. Add its pages next.`;
            break;
          case "add_page":
            await topUp(vars.pay);
            result = await contract.addPage(vars.jobId, vars.url, vars.sha256, vars.label, on);
            note = `${String(result.returned ?? "The page")} is open, with ${formatGen(vars.pay)} GEN behind it.`;
            break;
          case "remove_page":
            result = await contract.removePage(vars.pageId, on);
            note = "The page's pay is back in your credit.";
            break;
          case "close_job":
            result = await contract.closeJob(vars.jobId, on);
            note = "No new pages or reservations. Remove the open pages to get their pay back.";
            break;
          case "take":
            await topUp(vars.stake);
            result = await contract.take(vars.pageId, on);
            note = typeof result.returned === "string" ? `Yours until ${formatTime(result.returned)}.` : "The page is yours until its deadline.";
            break;
          case "submit":
            result = await contract.submit(vars.pageId, vars.text, on);
            note = "Your text is on record. Ask for a check before the deadline.";
            break;
          case "check": {
            result = await contract.check(vars.pageId, vars.mirror, on);
            const r = reading(result);
            note = `${percent(r.score ?? 0)} of words matched: the text ${CHECK_NOTE[r.verdict ?? ""] ?? "was checked."}`;
            break;
          }
          case "release":
            result = await contract.release(vars.pageId, on);
            note = `The page is open again. The stake went to the ${result.returned === "transcriber" ? "transcriber" : result.returned === "client" ? "client" : "owner the rules name"}.`;
            break;
          case "finalize":
            result = await contract.finalize(vars.pageId, on);
            note = "The transcriber has been credited and can withdraw.";
            break;
          case "dispute": {
            const stake = await contract.disputeStake(vars.pageId, vars.old, vars.next);
            await topUp(stake);
            result = await contract.dispute(vars.pageId, vars.box, vars.old, vars.next, vars.mirror, on);
            const r = reading(result);
            note =
              r.verdict === "NEW"
                ? "Both readings support your correction. The transcriber may now ask for one second reading."
                : r.verdict === "OLD"
                  ? `Both readings support the text as it was. Your ${formatGen(stake)} GEN stake went to the transcriber.`
                  : "The readings did not settle it, so nothing moved.";
            break;
          }
          case "second_reading": {
            await topUp(vars.fix);
            result = await contract.secondReading(vars.disputeId, vars.box, vars.mirror, on);
            const r = reading(result);
            note =
              r.verdict === "OLD"
                ? "The second reading supports the original text: the dispute is dismissed."
                : r.verdict === "NEW"
                  ? `The second reading agrees with the correction. It stands, and cost you ${formatGen(vars.fix)} GEN more.`
                  : "The second reading did not settle it, so the correction stands.";
            break;
          }
          case "settle":
            result = await contract.settle(vars.disputeId, on);
            note = "The text is corrected and the challenger is paid.";
            break;
          case "withdraw":
            result = await contract.withdraw(on);
            note = "GEN is on its way to your wallet; it arrives once the transaction is finalized.";
            break;
        }
        updateTx(logId, { state: "accepted", txHash: result.txHash, status: result.status, executionResult: result.executionResult, progress: note });
        return { kind: vars.kind, txHash: result.txHash, note };
      } catch (err) {
        const e = classifyError(err, "send");
        updateTx(logId, { state: "failed", txHash: e.txHash, error: { kind: e.kind, message: e.message, hint: e.hint, detail: e.detail, phase: e.phase } });
        error(`${WRITE_LABEL[vars.kind]}: not done`, { description: [e.message, e.hint].filter(Boolean).join(" "), duration: 12000 });
        throw e;
      } finally {
        setPending(null);
        directUntil = Date.now() + 60_000;
        for (const queryKey of [["view"], ["credit"], ["genBalance"]]) qc.invalidateQueries({ queryKey });
      }
    },
    onSuccess: ({ kind, note }) => success(WRITE_LABEL[kind], { description: note, duration: 10000 }),
  });

  return { write: mutation.mutateAsync, pending };
}
