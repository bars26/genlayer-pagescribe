"use client";

import type { ReactNode } from "react";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-muted-foreground">{hint}</span>}
    </label>
  );
}

const TONE = {
  open: "border-accent text-accent",
  busy: "border-[#8A5A00] text-[#7A4F00]",
  good: "border-accent bg-accent text-white",
  muted: "border-border text-muted-foreground",
};

export function StateTag({ tone, children }: { tone: keyof typeof TONE; children: ReactNode }) {
  return <span className={`whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${TONE[tone]}`}>{children}</span>;
}

export function Notice({ children, retry }: { children: ReactNode; retry?: () => void }) {
  return (
    <p role={retry ? "alert" : undefined} className="rounded-lg border border-border bg-card p-4 text-sm">
      {children}
      {retry && (
        <button type="button" className="ml-2 font-medium text-accent underline" onClick={retry}>
          Try again
        </button>
      )}
    </p>
  );
}
