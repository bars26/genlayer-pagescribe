"use client";

import { ArrowDownToLine, Loader2 } from "lucide-react";
import { formatGen } from "@/lib/contracts/types";
import { useWallet } from "@/lib/genlayer/wallet";
import { useCredit, useWrite } from "@/lib/hooks/usePageScribe";
import { Button } from "./ui/button";

/** GEN credited to the connected wallet. It only leaves the contract through withdraw(), to the caller. */
export function CreditCard() {
  const { address } = useWallet();
  const { data: credit, isError } = useCredit();
  const { write, pending } = useWrite();
  if (!address) return null;
  return (
    <section className="brand-card space-y-2 p-5 text-sm">
      <h3 className="text-lg font-semibold">Your credit</h3>
      <p className="display text-2xl">{credit === undefined ? (isError ? "Could not be read" : "…") : `${formatGen(credit)} GEN`}</p>
      <p className="text-muted-foreground">Pay and stakes are taken from here. The app first deposits whatever is missing.</p>
      <Button size="sm" disabled={!credit || !!pending} onClick={() => write({ kind: "withdraw" }).catch(() => {})}>
        {pending ? <Loader2 className="animate-spin" /> : <ArrowDownToLine />}
        Withdraw all
      </Button>
    </section>
  );
}
