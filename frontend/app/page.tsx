"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CreateJob, JobList } from "@/components/JobList";
import { CreditCard } from "@/components/CreditCard";
import { JobView } from "@/components/JobView";
import { Navbar } from "@/components/Navbar";
import { Notice } from "@/components/Field";
import { PageView } from "@/components/PageView";
import { TransactionPanel } from "@/components/TransactionPanel";
import { addressUrl, currentNetwork, hasContract } from "@/lib/network";

const STEPS = [
  ["Post pages", "A client sets the pay and adds scans. The SHA-256 of each scan is stored in the contract, so it cannot be swapped later."],
  ["Transcribe", "A transcriber reserves a page with a stake. Nobody else can submit a text for it until the deadline."],
  ["Check", "Validators read the scan without seeing the text. Plain code compares the two, and poor or unrelated texts fail."],
  ["Correct", "Anyone else can dispute a fragment. Validators read that part of the scan in two cut-outs. Each correction that stands is paid from the transcriber's money."],
];

function useHash(): string {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener("hashchange", cb);
      return () => window.removeEventListener("hashchange", cb);
    },
    () => window.location.hash,
    () => ""
  );
}

function Intro() {
  return (
    <section className="space-y-8">
      <div className="max-w-3xl space-y-4">
        <h1 className="display text-4xl leading-tight md:text-5xl">Pay for transcriptions that match the page.</h1>
        <p className="text-lg">
          PageScribe holds the pay for each manuscript page until a transcription passes a check against the scan and the time for corrections
          is over. It does not matter whether a person or an AI wrote the text.
        </p>
      </div>
      <ol className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="border-t border-border pt-3">
            <h2 className="font-semibold">{i + 1}. {title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function HomePage() {
  const [, kind, number] = /^#\/(job|page)_(\d{1,9})$/.exec(useHash()) ?? [];
  const id = kind && `${kind}_${number}`;
  // Braces matter: newer browsers return a promise from scrollTo, which React would take for a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-6xl flex-grow space-y-10 px-4 py-10">
        {!hasContract() && <Notice>This copy of the app has no contract address, so it cannot show or change anything yet.</Notice>}
        {kind === "page" ? <PageView key={id} pageId={id!} /> : kind === "job" ? <JobView key={id} jobId={id!} /> : (
          <>
            <Intro />
            {hasContract() && (
              <>
                <JobList />
                <CreateJob />
              </>
            )}
          </>
        )}
        <div className="grid items-start gap-6 md:grid-cols-2">
          <TransactionPanel />
          <CreditCard />
        </div>
      </main>
      <footer className="border-t border-border px-4 py-5 text-center text-sm text-muted-foreground">
        Runs on GenLayer Studio with test GEN, which has no value.
        {hasContract() && (
          <>
            {" "}
            <a className="underline" href={addressUrl(currentNetwork().contract)} target="_blank" rel="noopener noreferrer">
              View the contract
            </a>
          </>
        )}
      </footer>
    </div>
  );
}
