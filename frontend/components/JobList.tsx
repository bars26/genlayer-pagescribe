"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { formatGen, formatMinutes, parseGen } from "@/lib/contracts/types";
import { useWallet } from "@/lib/genlayer/wallet";
import { useJobs, useWrite } from "@/lib/hooks/usePageScribe";
import { Field, Notice, StateTag } from "./Field";
import { Pager } from "./Pager";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function JobList() {
  const [start, setStart] = useState(0);
  const { data, isPending, isError, refetch } = useJobs(start);
  return (
    <section className="space-y-4">
      <h2 className="display text-2xl">Jobs</h2>
      {isError ? (
        <Notice retry={() => refetch()}>The jobs could not be read from GenLayer Studio.</Notice>
      ) : isPending ? (
        <Notice>Reading the jobs from GenLayer Studio…</Notice>
      ) : data.jobs.length === 0 ? (
        <Notice>No jobs yet. Create the first one below.</Notice>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {data.jobs.map((j) => (
            <li key={j.id}>
              <a href={`#/${j.id}`} className="block p-4 hover:bg-secondary">
                <span className="flex items-start justify-between gap-3">
                  <span className="font-semibold">{j.title}</span>
                  <StateTag tone={j.closed ? "muted" : "open"}>{j.closed ? "Closed" : "Open"}</StateTag>
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {formatGen(j.pay)} GEN per page · {j.n_done} of {j.n_pages} pages paid out · at least {formatMinutes(j.dispute_minutes)} to dispute
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager start={start} total={data.total} onStart={setStart} />}
    </section>
  );
}

const DEFAULTS = { title: "", pay: "1", stake: "0.2", fix: "0.1", work: "1440", dispute: "1440", contest: "720" };

/** The contract's limits, checked before the wallet opens. */
function jobProblem(f: typeof DEFAULTS): string | null {
  const [pay, stake, fix] = [parseGen(f.pay), parseGen(f.stake), parseGen(f.fix)];
  const minutes = (v: string, low: number, high: number) => /^\d{1,5}$/.test(v) && Number(v) >= low && Number(v) <= high;
  if (f.title.trim().length < 3) return "Give the job a title of at least 3 characters.";
  if (pay === null || stake === null || fix === null) return "Pay, stake and correction fee must be amounts in GEN.";
  if (pay < 10n ** 16n || fix < 10n ** 15n) return "Pay at least 0.01 GEN per page and 0.001 GEN per correction.";
  if (stake < fix) return "The stake must be at least one correction fee.";
  if (pay < 5n * fix) return "Pay must be at least 5 correction fees.";
  if (pay + stake > 40n * fix) return "Pay plus stake can be at most 40 correction fees.";
  if (!minutes(f.work, 120, 43200) || !minutes(f.dispute, 120, 43200)) return "Working and dispute time must be 120 to 43200 minutes.";
  if (!minutes(f.contest, 120, 1440)) return "Time for a second reading must be 120 to 1440 minutes.";
  return null;
}

export function CreateJob() {
  const { address } = useWallet();
  const { write, pending } = useWrite();
  const [f, setF] = useState(DEFAULTS);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (k: keyof typeof DEFAULTS) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  return (
    <details className="rounded-lg border border-border bg-card p-5">
      <summary className="cursor-pointer font-semibold">Create a job</summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const found = jobProblem(f);
          setProblem(found);
          if (found) return;
          write({
            kind: "create_job",
            input: {
              title: f.title.trim(),
              pay: parseGen(f.pay)!,
              stake: parseGen(f.stake)!,
              fix: parseGen(f.fix)!,
              workMinutes: Number(f.work),
              disputeMinutes: Number(f.dispute),
              contestMinutes: Number(f.contest),
            },
          })
            .then(() => setF(DEFAULTS))
            .catch(() => {});
        }}
      >
        <Field label="Title">
          <Input {...set("title")} maxLength={120} placeholder="Letters to a physician, 1746 to 1794" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Pay per page (GEN)">
            <Input {...set("pay")} inputMode="decimal" />
          </Field>
          <Field label="Transcriber's stake (GEN)">
            <Input {...set("stake")} inputMode="decimal" />
          </Field>
          <Field label="Fee per correction (GEN)" hint="Comes out of the transcriber's money.">
            <Input {...set("fix")} inputMode="decimal" />
          </Field>
          <Field label="Time to transcribe (minutes)">
            <Input {...set("work")} inputMode="numeric" />
          </Field>
          <Field label="Time to dispute (minutes)">
            <Input {...set("dispute")} inputMode="numeric" />
          </Field>
          <Field label="Time for a second reading (minutes)">
            <Input {...set("contest")} inputMode="numeric" />
          </Field>
        </div>
        <p className="text-sm text-muted-foreground">These terms apply to every page of the job and never change. Each period starts when its transaction is sent, and transactions can wait in a queue, so allow plenty of time. You pay for each page when you add it.</p>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <Button type="submit" disabled={!address || !!pending}>
          {pending && <Loader2 className="animate-spin" />}
          {address ? "Create job" : "Connect a wallet to create a job"}
        </Button>
      </form>
    </details>
  );
}
