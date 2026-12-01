"use client";

import { AccountPanel } from "./AccountPanel";
import { BrandMark } from "./BrandMark";
import { FaucetButton } from "./FaucetButton";
import { WrongNetwork } from "./WrongNetwork";

export function Navbar() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <a href="#/" className="flex items-center gap-2.5">
          <BrandMark size={32} />
          <span className="display hidden text-xl min-[420px]:inline">PageScribe</span>
        </a>
        <div className="flex items-center gap-2">
          <WrongNetwork />
          <FaucetButton />
          <AccountPanel />
        </div>
      </div>
    </header>
  );
}
