"use client";

import { LIST_LIMIT } from "@/lib/contracts/types";
import { Button } from "./ui/button";

/** Steps through a list the contract returns 25 items at a time. */
export function Pager({ start, total, onStart }: { start: number; total: number; onStart: (start: number) => void }) {
  if (total <= LIST_LIMIT && start === 0) return null;
  return (
    <div className="flex items-center gap-3 text-sm">
      <Button size="sm" variant="secondary" disabled={start === 0} onClick={() => onStart(Math.max(0, start - LIST_LIMIT))}>
        Previous
      </Button>
      <span className="text-muted-foreground">
        {Math.min(start + 1, total)} to {Math.min(start + LIST_LIMIT, total)} of {total}
      </span>
      <Button size="sm" variant="secondary" disabled={start + LIST_LIMIT >= total} onClick={() => onStart(start + LIST_LIMIT)}>
        Next
      </Button>
    </div>
  );
}
