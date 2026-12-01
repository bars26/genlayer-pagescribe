"use client";

import { useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  DISPUTE_STATE, MAX_CHECKS, PAGE_STATE, actionsFor, at, formatGen, formatTime, percent, sameAddress, timeLeft, wei,
  type Box, type Dispute, type LineReading, type Page,
} from "@/lib/contracts/types";
import type { PageView as View } from "@/lib/contracts/read";
import { useWallet } from "@/lib/genlayer/wallet";
import { useNow } from "@/lib/hooks/useNow";
import { usePage, useWrite, type WriteVars } from "@/lib/hooks/usePageScribe";
import { addressUrl } from "@/lib/network";
import { Field, Notice, StateTag } from "./Field";
import { Pager } from "./Pager";
import { ScanViewer } from "./ScanViewer";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Drawing = "dispute" | "second" | null;

export function PageView({ pageId }: { pageId: string }) {
  const [start, setStart] = useState(0);
  const { data, isPending, isError, refetch } = usePage(pageId, start);
  if (isError && !data) return <Notice retry={() => refetch()}>This page could not be read from GenLayer Studio.</Notice>;
  if (isPending || !data) return <Notice>Reading the page from GenLayer Studio…</Notice>;
  return <Loaded key={pageId} view={data} start={start} onStart={setStart} />;
}

function Loaded({ view, start, onStart }: { view: View; start: number; onStart: (n: number) => void }) {
  const { page, job, disputes, total } = view;
  const { address } = useWallet();
  const now = useNow();
  const { write, pending } = useWrite();
  const [mirror, setMirror] = useState("");
  const [drawing, setDrawing] = useState<Drawing>(null);
  const [box, setBox] = useState<Box | null>(null);
  const [boxError, setBoxError] = useState<string | null>(null);
  const [shown, setShown] = useState<Box | null>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const can = actionsFor(page, job, address, now);
  const waiting = disputes.find((d) => d.id === page.pending);
  const isScribe = sameAddress(address, page.transcriber);
  const canAnswer = !!waiting && isScribe;
  const canSettle = !!waiting && !!address && now >= at(waiting.contest_until);
  const mode: Drawing = drawing === "dispute" && can.has("dispute") ? "dispute" : drawing === "second" && canAnswer ? "second" : null;

  const run = (vars: WriteVars) => write(vars).then(() => true, () => false);
  const startDrawing = (next: Drawing) => {
    setDrawing(next);
    setBox(null);
    setBoxError(null);
    setShown(null);
  };
  const button = (vars: WriteVars, label: string) => (
    <Button disabled={!!pending} onClick={() => void run(vars)}>
      {pending === vars.kind && <Loader2 className="animate-spin" />}
      {label}
    </Button>
  );

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <a href={`#/${job.id}`} className="text-sm text-accent underline">{job.title}</a>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="display text-3xl">{page.label || `Page ${page.number + 1}`}</h1>
          <StateTag tone={PAGE_STATE[page.state].tone}>{PAGE_STATE[page.state].label}</StateTag>
        </div>
        <p className="text-sm text-muted-foreground">
          {status(page, now)}
          {page.transcriber && (
            <>
              {" "}Transcriber:{" "}
              <a className="mono underline" href={addressUrl(page.transcriber)} target="_blank" rel="noopener noreferrer">
                {page.transcriber.slice(0, 6)}…{page.transcriber.slice(-4)}
              </a>
            </>
          )}
        </p>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <ScanViewer
          url={page.url}
          sha256={page.sha256}
          marks={shown ? [shown] : []}
          box={mode ? box : null}
          onBox={
            mode
              ? (next, problem) => {
                  setBox(next);
                  setBoxError(problem);
                }
              : undefined
          }
        />

        <div className="space-y-5">
          <section className="rounded-lg border border-border bg-card p-5">
            <h2 className="mb-3 text-lg font-semibold">Transcription</h2>
            {page.text ? (
              <div ref={textRef} className="manuscript">{page.text}</div>
            ) : (
              <p className="text-sm text-muted-foreground">No text yet.</p>
            )}
            {page.verdict && (
              <p className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">
                Last page check: {page.verdict}, {percent(page.score)} of words matched. This check stops poor and unrelated texts. It can miss
                errors in up to about 1 word in 10, so compare the details with the scan.
                {page.n_fixes > 0 && " It was made before the corrections below."}
              </p>
            )}
          </section>

          {can.has("submit") && <Editor key={`${page.id}/${page.n_takes}`} page={page} busy={!!pending} onSubmit={(text) => run({ kind: "submit", pageId: page.id, text })} />}

          <div className="flex flex-wrap gap-2 empty:hidden">
            {can.has("take") && button({ kind: "take", pageId: page.id, stake: wei(job.stake) }, `Reserve for a ${formatGen(job.stake)} GEN stake`)}
            {can.has("check") && button({ kind: "check", pageId: page.id, mirror: mirror.trim() }, `Check the text (${page.checks} of ${MAX_CHECKS} used)`)}
            {can.has("release") && button({ kind: "release", pageId: page.id }, "Release the page")}
            {can.has("finalize") && button({ kind: "finalize", pageId: page.id }, `Pay out ${formatGen(page.hold)} GEN`)}
            {can.has("remove") && button({ kind: "remove_page", pageId: page.id }, "Remove and take back the pay")}
            {canSettle && button({ kind: "settle", disputeId: waiting!.id }, "Apply the correction")}
            {can.has("dispute") && !mode && (
              <Button variant="secondary" onClick={() => startDrawing("dispute")}>Dispute a fragment</Button>
            )}
            {canAnswer && !mode && (
              <Button variant="secondary" onClick={() => startDrawing("second")}>Ask for a second reading</Button>
            )}
          </div>
          {!address && page.state !== "done" && page.state !== "removed" && (
            <p className="text-sm text-muted-foreground">Connect a wallet to see what you can do with this page.</p>
          )}

          {mode === "dispute" && (
            <DisputeForm
              page={page}
              box={box}
              boxError={boxError}
              busy={!!pending}
              selection={() => selectedIn(textRef.current)}
              onCancel={() => startDrawing(null)}
              onSend={async (old, next) => {
                if (box && (await run({ kind: "dispute", pageId: page.id, box, old, next, mirror: mirror.trim() }))) startDrawing(null);
              }}
            />
          )}
          {mode === "second" && waiting && (
            <section className="space-y-3 rounded-lg border border-border bg-card p-5 text-sm">
              <h2 className="text-lg font-semibold">Second reading</h2>
              <p>
                Draw your own box around <q>{waiting.old}</q>. You get one second reading. Only a ruling for your text overturns the correction. If
                the validators agree with the correction again, you pay the challenger {formatGen(job.fix)} GEN more.
              </p>
              <BoxStatus box={box} problem={boxError} />
              <div className="flex gap-2">
                <Button
                  disabled={!box || !!boxError || !!pending}
                  onClick={async () => {
                    if (box && (await run({ kind: "second_reading", disputeId: waiting.id, fix: wei(job.fix), box, mirror: mirror.trim() }))) startDrawing(null);
                  }}
                >
                  {pending && <Loader2 className="animate-spin" />}
                  Ask validators to read again
                </Button>
                <Button variant="ghost" onClick={() => startDrawing(null)}>Cancel</Button>
              </div>
            </section>
          )}

          {(can.has("check") || mode) && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Scan address not working?</summary>
              <div className="mt-2">
                <Field label="Another address of the same file" hint="Validators use it for your next reading, if its SHA-256 matches.">
                  <Input value={mirror} onChange={(e) => setMirror(e.target.value)} maxLength={400} placeholder="https://…" />
                </Field>
              </div>
            </details>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Disputes</h2>
            {disputes.length === 0 && <p className="text-sm text-muted-foreground">No disputes on this page.</p>}
            {disputes.map((d) => (
              <DisputeCard key={d.id} dispute={d} now={now} onShow={mode ? undefined : setShown} />
            ))}
            <Pager start={start} total={total} onStart={onStart} />
          </section>
        </div>
      </div>
    </div>
  );
}

function status(p: Page, now: number): string {
  switch (p.state) {
    case "open":
      return `Waiting for a transcriber. ${formatGen(p.hold)} GEN is held for it.`;
    case "taken":
      return now < at(p.work_until)
        ? `Reserved until ${formatTime(p.work_until)} (${timeLeft(p.work_until, now)}).`
        : `The deadline passed on ${formatTime(p.work_until)} without a passing text.`;
    case "held":
      if (p.pending) return "A dispute must be decided before anything else happens.";
      return now < at(p.dispute_until)
        ? `Open to disputes. It can be paid out from ${formatTime(p.dispute_until)} (${timeLeft(p.dispute_until, now)}). ${formatGen(p.hold)} GEN is held.`
        : `${formatGen(p.hold)} GEN can be paid out now. Until then, the page can still be disputed.`;
    case "done":
      return `The transcriber was credited ${formatGen(p.paid)} GEN on ${formatTime(p.done_at)}.`;
    case "removed":
      return "The client took this page back.";
  }
}

function selectedIn(el: HTMLElement | null): string {
  const s = window.getSelection();
  return el && s && s.rangeCount && el.contains(s.getRangeAt(0).commonAncestorContainer) ? s.toString().trim() : "";
}

function Editor({ page, busy, onSubmit }: { page: Page; busy: boolean; onSubmit: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(page.text);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void onSubmit(text);
      }}
    >
      <Field
        label={page.has_text ? "Replace your text" : "Your text"}
        hint="Keep the original spelling. Put [?] after a word you are unsure of, or in place of one you cannot read: at most 1 word in 20, or 2 on a short page. The text is public as soon as you submit it."
      >
        <textarea
          className="manuscript min-h-64 w-full rounded-md border border-border bg-card p-3"
          value={text}
          maxLength={6000}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <Button type="submit" disabled={busy || !text.trim() || text.trim() === page.text}>
        {busy && <Loader2 className="animate-spin" />}
        Submit text
      </Button>
    </form>
  );
}

function BoxStatus({ box, problem }: { box: Box | null; problem: string | null }) {
  if (problem) return <p role="alert" className="text-destructive">{problem}</p>;
  return <p className="text-muted-foreground">{box ? `Box: ${box.join(", ")} (left, top, width, height)` : "No box yet: drag over the line on the scan."}</p>;
}

function DisputeForm({ page, box, boxError, busy, selection, onSend, onCancel }: {
  page: Page;
  box: Box | null;
  boxError: string | null;
  busy: boolean;
  selection: () => string;
  onSend: (old: string, next: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [old, setOld] = useState("");
  const [next, setNext] = useState("");
  const [hint, setHint] = useState("");
  const found = !old.trim() || page.text.split(old.trim()).length === 2;
  return (
    <form
      className="space-y-4 rounded-lg border border-border bg-card p-5 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        void onSend(old.trim(), next.trim());
      }}
    >
      <h2 className="text-lg font-semibold">Dispute a fragment</h2>
      <p>
        Select the wrong word in the transcription with a few words on each side, then press the button. Change only the wrong part, and draw a box
        around the whole quote on the scan.
      </p>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          const s = selection();
          setHint(s ? "" : "Select some of the transcription first.");
          if (!s) return;
          setOld(s);
          setNext(s);
        }}
      >
        Use the selected text
      </Button>
      {hint && <p role="alert" className="text-destructive">{hint}</p>}
      <Field label="The text says">
        <textarea className="manuscript w-full rounded-md border border-border bg-background p-2" rows={2} maxLength={300} value={old} onChange={(e) => setOld(e.target.value)} />
      </Field>
      {!found && <p role="alert" className="text-destructive">This must be copied from the text and appear in it exactly once.</p>}
      <Field label="The scan says">
        <textarea className="manuscript w-full rounded-md border border-border bg-background p-2" rows={2} maxLength={300} value={next} onChange={(e) => setNext(e.target.value)} />
      </Field>
      <BoxStatus box={box} problem={boxError} />
      <p className="text-muted-foreground">
        Each validator reads two cut-outs, one narrow and one wide. If both support the old text, your stake goes to the transcriber. If they
        support yours and it stands, you get your stake back and one correction fee. The app checks the stake and deposits what is missing first.
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !box || !!boxError || !found || !old.trim() || !next.trim() || old.trim() === next.trim()}>
          {busy && <Loader2 className="animate-spin" />}
          Send the dispute
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function Readings({ title, reading }: { title: string; reading: LineReading }) {
  return (
    <div className="space-y-1">
      <p className="font-medium">
        {title}: {reading.verdict}
      </p>
      {reading.readings.map((text, i) => (
        <p key={i} className="text-muted-foreground">
          {i === 0 ? "Narrow" : "Wide"} cut-out (old {percent(reading.scores[i * 2])}, new {percent(reading.scores[i * 2 + 1])}):{" "}
          <q className="manuscript">{text}</q>
        </p>
      ))}
    </div>
  );
}

function DisputeCard({ dispute: d, now, onShow }: { dispute: Dispute; now: number; onShow?: (box: Box) => void }) {
  return (
    <article className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
      <p className="manuscript">
        <del className="text-muted-foreground">{d.old}</del>
        <br />
        <ins className="text-destructive no-underline">{d.new}</ins>
      </p>
      <p className="font-medium">
        {DISPUTE_STATE[d.state]}
        {d.state === "pending" && (now < at(d.contest_until) ? ` (${timeLeft(d.contest_until, now)})` : ". The correction can now be applied; until then, the transcriber can still ask")}.
      </p>
      <p className="text-muted-foreground">
        Stake {formatGen(d.stake)} GEN, {formatTime(d.at)}
      </p>
      <details>
        <summary className="cursor-pointer text-accent">What the leader&apos;s model read</summary>
        <div className="mt-2 space-y-3">
          <Readings title="First ruling" reading={d.ruling} />
          {d.second && <Readings title="Second ruling" reading={d.second} />}
          {onShow && (
            <div className="flex flex-wrap gap-2 empty:hidden">
              <Button size="sm" variant="secondary" onClick={() => onShow(d.box)}>Show the box</Button>
              {d.second?.box && <Button size="sm" variant="secondary" onClick={() => onShow(d.second!.box!)}>Show the second box</Button>}
            </div>
          )}
        </div>
      </details>
    </article>
  );
}
