import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import type { Network } from "../network";
import type { Box, Dispute, Page } from "./types";
import type { ReadFn } from "./read";
import { TxError, classifyError, rawMessage } from "../utils/errors";
import { withBackoff } from "../utils/retry";
import { takeSlot } from "../utils/rateBudget";

export type TxStep = "awaiting_wallet" | "submitted" | "retrying" | "accepted";

export interface TxProgress {
  step: TxStep;
  txHash?: string;
  message?: string;
}

export interface TxResult {
  txHash: string;
  status: string;
  executionResult: string;
  receipt: any;
  /** The contract method's return value (an id, an amount, or a reading's result as JSON). */
  returned?: unknown;
}

/**
 * Pull the contract-execution outcome out of a consensus receipt.
 *   result.status "rollback" -> the contract raised; payload is its message.
 *   result.status "return"   -> payload.readable is the JSON-encoded return value.
 */
export function executionOutcome(receipt: any): { result: string; message: string; returned: unknown } {
  const lr = receipt?.consensus_data?.leader_receipt;
  const first = Array.isArray(lr) ? lr[0] : lr;
  const result = String(first?.execution_result ?? receipt?.execution_result ?? "UNKNOWN");
  const r = first?.result ?? {};
  let returned: unknown = undefined;
  if (r?.status === "return") {
    const readable = r?.payload?.readable;
    try {
      returned = typeof readable === "string" ? JSON.parse(readable) : readable;
    } catch {
      returned = readable;
    }
  }
  const g = first?.genvm_result ?? {};
  const message = [
    r?.status === "rollback" && typeof r?.payload === "string" ? r.payload : "",
    g.error_description,
    typeof g.stderr === "string" ? (g.stderr.match(/UserError[^\n]*/)?.[0] ?? "") : "",
    Array.isArray(g.raw_error?.causes) ? g.raw_error.causes.join(",") : "",
  ]
    .filter((s) => typeof s === "string" && s.trim().length > 0)
    .join(" | ");
  return { result, message, returned };
}

const WRITE_EFFECT: Record<string, string> = {
  deposit: "nothing was credited",
  withdraw: "nothing was sent",
  create_job: "no job was created",
  add_page: "no page was added and no pay was taken",
  remove_page: "the page stays in the job",
  close_job: "the job stays open",
  take: "the page was not reserved and no stake was taken",
  submit: "the text was not recorded",
  check: "no check was used",
  release: "the page stays reserved",
  finalize: "nothing was paid out",
  dispute: "no dispute was recorded and no stake was taken",
  second_reading: "the second reading was not used",
  settle: "the dispute is still pending",
};

/** Calls in which validators fetch the scan and a model reads it: each phase gets more time. */
const READS = new Set(["check", "dispute", "second_reading"]);

export interface JobInput {
  title: string;
  pay: bigint;
  stake: bigint;
  fix: bigint;
  workMinutes: number;
  disputeMinutes: number;
  contestMinutes: number;
}

type OnProgress = (p: TxProgress) => void;

/** Typed wrapper around the PageScribe Intelligent Contract on GenLayer Studio. */
class PageScribe {
  private contractAddress: `0x${string}`;
  private client: any;

  constructor(network: Network, address?: string | null) {
    this.contractAddress = network.contract as `0x${string}`;
    const config: any = { chain: studionet, endpoint: network.rpc };
    if (address) config.account = address as `0x${string}`;
    this.client = createClient(config);
  }

  /** A view call. Each attempt draws on the tab's rate budget. */
  read: ReadFn = (functionName, args) =>
    withBackoff(
      async () => {
        await takeSlot();
        return String(await this.client.readContract({ address: this.contractAddress, functionName, args }));
      },
      { phase: "read", attempts: 3 }
    );

  creditOf = async (address: string) => BigInt(await this.read("credit_of", [address.toLowerCase()]));
  getPage = async (id: string) => JSON.parse(await this.read("get_page", [id])) as Page;
  getDispute = async (id: string) => JSON.parse(await this.read("get_dispute", [id])) as Dispute;
  /** What this correction costs to dispute now. Fails if the contract would refuse it. */
  disputeStake = async (pageId: string, old: string, next: string) => BigInt(await this.read("dispute_stake", [pageId, old, next]));

  async getTransactionStatus(txHash: string): Promise<string> {
    const tx: any = await withBackoff(() => this.client.getTransaction({ hash: txHash as `0x${string}` }), { phase: "read" });
    return String(tx?.statusName ?? tx?.status_name ?? tx?.status ?? "UNKNOWN");
  }

  deposit = (amount: bigint, on?: OnProgress) => this.write("deposit", [], amount, on);
  withdraw = (on?: OnProgress) => this.write("withdraw", [], 0n, on);
  createJob = (j: JobInput, on?: OnProgress) =>
    this.write("create_job", [j.title, j.pay, j.stake, j.fix, BigInt(j.workMinutes), BigInt(j.disputeMinutes), BigInt(j.contestMinutes)], 0n, on);
  addPage = (jobId: string, url: string, sha256: string, label: string, on?: OnProgress) =>
    this.write("add_page", [jobId, url, sha256, label], 0n, on);
  removePage = (pageId: string, on?: OnProgress) => this.write("remove_page", [pageId], 0n, on);
  closeJob = (jobId: string, on?: OnProgress) => this.write("close_job", [jobId], 0n, on);
  take = (pageId: string, on?: OnProgress) => this.write("take", [pageId], 0n, on);
  submit = (pageId: string, text: string, on?: OnProgress) => this.write("submit", [pageId, text], 0n, on);
  check = (pageId: string, mirror: string, on?: OnProgress) => this.write("check", [pageId, mirror], 0n, on);
  release = (pageId: string, on?: OnProgress) => this.write("release", [pageId], 0n, on);
  finalize = (pageId: string, on?: OnProgress) => this.write("finalize", [pageId], 0n, on);
  dispute = (pageId: string, box: Box, old: string, next: string, mirror: string, on?: OnProgress) =>
    this.write("dispute", [pageId, JSON.stringify(box), old, next, mirror], 0n, on);
  secondReading = (disputeId: string, box: Box, mirror: string, on?: OnProgress) =>
    this.write("second_reading", [disputeId, JSON.stringify(box), mirror], 0n, on);
  settle = (disputeId: string, on?: OnProgress) => this.write("settle", [disputeId], 0n, on);

  /** GenLayer Studio charges every transaction a fee distribution: estimate it and send it with the write. */
  private async fees(functionName: string) {
    const time = READS.has(functionName) ? 500n : 120n;
    try {
      const est = await this.client.estimateTransactionFees({ leaderTimeunitsAllocation: time, validatorTimeunitsAllocation: time });
      return { distribution: est.distribution, feeValue: est.feeValue };
    } catch (err) {
      throw classifyError(err, "estimate");
    }
  }

  /**
   * Send a write and wait for consensus. Sends are never auto-retried (each attempt would
   * prompt the wallet again); receipt polling is, because the hash is already known.
   * A call the contract reverted is still ACCEPTED by consensus, so the receipt's
   * execution_result is checked and a revert is reported as such.
   */
  private async write(functionName: string, args: unknown[], value: bigint, onProgress?: OnProgress): Promise<TxResult> {
    await takeSlot((ms) =>
      onProgress?.({ step: "retrying", message: `Waiting ${Math.ceil(ms / 1000)}s to stay under GenLayer Studio's 30 requests per minute.` })
    );
    onProgress?.({ step: "awaiting_wallet", message: "Approve the transaction in your wallet." });
    let txHash: string;
    try {
      txHash = (await this.client.writeContract({ address: this.contractAddress, functionName, args, value, fees: await this.fees(functionName) })) as string;
    } catch (err) {
      throw classifyError(err, "send");
    }
    const reading = READS.has(functionName)
      ? "Validators are reading the scan. This usually takes 1 to 8 minutes, and longer when GenLayer Studio is busy. Keep this tab open."
      : "Waiting for consensus.";
    onProgress?.({ step: "submitted", txHash, message: `Transaction sent. ${reading}` });

    let receipt: any;
    try {
      receipt = await withBackoff(
        () => this.client.waitForTransactionReceipt({ hash: txHash, status: "ACCEPTED" as any, retries: 240, interval: 5000 }),
        {
          phase: "confirm",
          onRetry: (i) => onProgress?.({ step: "retrying", txHash, message: `RPC busy while confirming; retrying in ${Math.round(i.waitMs / 1000)}s` }),
        }
      );
    } catch (err) {
      throw classifyError(err, "confirm", txHash);
    }

    const status = String(receipt?.statusName ?? receipt?.status_name ?? "ACCEPTED");
    const outcome = executionOutcome(receipt);
    // After rotating leaders without agreeing, a round ends "Undetermined": the leader's result is in the receipt, but
    // nothing was applied.
    // A receipt can read ACCEPTED while leaders are still rotating: wait until the last round is final.
    let rounds: any[] = receipt?.consensus_history?.consensus_results ?? [];
    for (let poll = 0; rounds.length && !["Accepted", "Undetermined"].includes(rounds.at(-1)?.consensus_round) && poll < 180; poll++) {
      onProgress?.({ step: "submitted", txHash, message: "Validators are still deciding (a new leader is taking over)." });
      await new Promise((r) => setTimeout(r, 5000));
      try {
        rounds = ((await this.client.getTransaction({ hash: txHash as any })) as any)?.consensus_history?.consensus_results ?? rounds;
      } catch {
        // keep the last rounds we saw
      }
    }
    if (rounds.length && rounds.at(-1)?.consensus_round === "Undetermined") {
      throw new TxError({
        kind: "accepted_no_effect",
        phase: "verify",
        txHash,
        message: `The validators could not agree, so ${WRITE_EFFECT[functionName] ?? "nothing changed"}.`,
        hint: "No stake was taken, and deposited GEN stays credited to you. You can send it again.",
        detail: rounds.map((r: any) => r?.consensus_round).join(" → "),
      });
    }
    onProgress?.({ step: "accepted", txHash, message: `Consensus status: ${status}` });
    if (outcome.result === "ERROR") {
      throw new TxError({
        kind: "accepted_no_effect",
        phase: "verify",
        txHash,
        message: `The transaction was ACCEPTED, but the contract rejected the call, so ${WRITE_EFFECT[functionName] ?? "nothing changed"}.`,
        hint: outcome.message ? `Contract message: ${outcome.message}` : "Open the transaction in the explorer for details.",
        detail: outcome.message || rawMessage(receipt?.result) || "execution_result: ERROR",
      });
    }
    return { txHash, status, executionResult: outcome.result, receipt, returned: outcome.returned };
  }
}

export default PageScribe;
