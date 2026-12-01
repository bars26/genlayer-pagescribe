"use client";

import { useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { PAGE_STATE, at, formatGen, formatMinutes, sameAddress, timeLeft, wei, type Job, type PageSummary } from "@/lib/contracts/types";
import { useWallet } from "@/lib/genlayer/wallet";
import { useNow } from "@/lib/hooks/useNow";
import { useJobPages, useWrite } from "@/lib/hooks/usePageScribe";
import { convertImage, fetchPinned, type Converted } from "@/lib/scan";
import { Field, Notice, StateTag } from "./Field";
import { Pager } from "./Pager";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function Terms({ job }: { job: Job }) {
  const rows = [
    ["Pay per page", `${formatGen(job.pay)} GEN`],
    ["Transcriber's stake", `${formatGen(job.stake)} GEN`],
    ["Fee per correction", `${formatGen(job.fix)} GEN`],
    ["Time to transcribe", formatMinutes(job.work_minutes)],
    ["Minimum time to dispute", formatMinutes(job.dispute_minutes)],
    ["Minimum time for a second reading", formatMinutes(job.contest_minutes)],
  ];
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function pageStatus(p: PageSummary, now: number): string {
  if (p.state === "taken") return now < at(p.work_until) ? timeLeft(p.work_until, now) : "deadline passed";
  if (p.state === "held") {
    if (p.pending) return "a dispute is pending";
    return now < at(p.dispute_until) ? `no payout yet: ${timeLeft(p.dispute_until, now)}` : "ready to pay out";
  }
  if (p.state === "done") return `${formatGen(p.paid)} GEN, ${p.n_fixes} correction${p.n_fixes === 1 ? "" : "s"}`;
  return "";
}

export function JobView({ jobId }: { jobId: string }) {
  const { address } = useWallet();
  const now = useNow();
  const [start, setStart] = useState(0);
  const { data, isError, refetch } = useJobPages(jobId, start);
  const { write, pending } = useWrite();
  if (!data) {
    return isError ? (
      <Notice retry={() => refetch()}>This job could not be read from GenLayer Studio.</Notice>
    ) : (
      <Notice>Reading the job from GenLayer Studio…</Notice>
    );
  }
  const { job } = data;
  const mine = sameAddress(address, job.client) && !job.closed;

  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <a href="#/" className="text-sm text-accent underline">All jobs</a>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="display text-3xl">{job.title}</h1>
          <StateTag tone={job.closed ? "muted" : "open"}>{job.closed ? "Closed" : "Open"}</StateTag>
        </div>
        <Terms job={job} />
      </header>

      {isError && <Notice retry={() => refetch()}>This may be out of date: GenLayer Studio could not be read just now.</Notice>}
      {data.pages.length === 0 ? (
        <Notice>This job has no pages yet.</Notice>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {data.pages.map((p) => (
            <li key={p.id}>
              <a href={`#/${p.id}`} className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-secondary">
                <span>
                  <span className="font-medium">{p.label || `Page ${p.number + 1}`}</span>
                  <span className="ml-2 text-sm text-muted-foreground">{pageStatus(p, now)}</span>
                </span>
                <StateTag tone={PAGE_STATE[p.state].tone}>{PAGE_STATE[p.state].label}</StateTag>
              </a>
            </li>
          ))}
        </ul>
      )}
      <Pager start={start} total={data.total} onStart={setStart} />

      {mine && <AddPage job={job} />}
      {mine && (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">Closing stops new pages and reservations, and cannot be undone. Reserved pages finish on the agreed terms.</p>
          <Button variant="secondary" disabled={!!pending} onClick={() => write({ kind: "close_job", jobId: job.id }).catch(() => {})}>
            {pending && <Loader2 className="animate-spin" />}
            Close job
          </Button>
        </div>
      )}
    </div>
  );
}

function AddPage({ job }: { job: Job }) {
  const { write, pending } = useWrite();
  const [url, setUrl] = useState("");
  const [sha256, setSha] = useState("");
  const [label, setLabel] = useState("");
  const [problem, setProblem] = useState("");
  const [checking, setChecking] = useState(false);
  const pay = wei(job.pay);

  const submit = async () => {
    setProblem("");
    const hash = sha256.trim().toLowerCase();
    if (!/^https:\/\/\S+$/.test(url.trim())) return setProblem("Enter the scan's https:// address.");
    if (!/^[0-9a-f]{64}$/.test(hash)) return setProblem("The SHA-256 is 64 letters and digits; the converter shows it.");
    setChecking(true);
    try {
      await fetchPinned(url.trim(), hash);
    } catch (err) {
      return setProblem(`Checking the scan before you pay: ${err instanceof Error ? err.message : String(err)}.`);
    } finally {
      setChecking(false);
    }
    write({ kind: "add_page", jobId: job.id, pay, url: url.trim(), sha256: hash, label: label.trim() })
      .then(() => {
        setUrl("");
        setSha("");
        setLabel("");
      })
      .catch(() => {});
  };

  return (
    <section className="space-y-5 rounded-lg border border-border bg-card p-5">
      <h2 className="text-xl font-semibold">Add a page</h2>
      <Converter onHash={setSha} />
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Field label="Address of the converted scan" hint="Host the converted file somewhere public first. Any address that serves the same bytes works later, too.">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} maxLength={400} placeholder="https://…/page-1.png" />
        </Field>
        <Field label="SHA-256">
          <Input className="mono" value={sha256} onChange={(e) => setSha(e.target.value)} maxLength={64} />
        </Field>
        <Field label="Label (optional)">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} placeholder="Letter 4, first side" />
        </Field>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        <Button type="submit" disabled={checking || !!pending}>
          {(checking || pending) && <Loader2 className="animate-spin" />}
          {checking ? "Checking the scan…" : `Add page for ${formatGen(pay)} GEN`}
        </Button>
      </form>
    </section>
  );
}

/** Turns a photo or scan into the plain grey PNG the contract reads. Nothing leaves the browser. */
function Converter({ onHash }: { onHash: (sha256: string) => void }) {
  const [out, setOut] = useState<(Converted & { href: string; name: string }) | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.href)), [out]);

  const convert = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setProblem("");
    setOut(null);
    try {
      const made = await convertImage(file);
      const href = URL.createObjectURL(new Blob([made.bytes], { type: "image/png" }));
      setOut({ ...made, href, name: `${file.name.replace(/\.[^.]*$/, "") || "page"}-grey.png` });
      onHash(made.sha256);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <p>
        The contract reads plain grey PNGs of up to 4 MB and 4 million pixels. Convert your image here; it stays in your browser.
      </p>
      <input type="file" accept="image/*" aria-label="Image to convert" onChange={(e) => convert(e.target.files?.[0])} />
      {busy && <p className="flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Converting…</p>}
      {problem && <p role="alert" className="text-destructive">The image could not be converted: {problem}</p>}
      {out && (
        <div className="space-y-2">
          <p>
            {out.width} × {out.height} pixels, {(out.bytes.length / 1e6).toFixed(2)} MB{out.scaled ? ", scaled down to fit" : ""}. Its SHA-256 is filled in below.
          </p>
          <Button size="sm" variant="secondary" asChild>
            <a href={out.href} download={out.name}>
              <Download /> Save {out.name}
            </a>
          </Button>
        </div>
      )}
    </div>
  );
}
