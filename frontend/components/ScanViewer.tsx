"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Loader2, ShieldCheck, ZoomIn, ZoomOut } from "lucide-react";
import type { Box } from "@/lib/contracts/types";
import { MIN_BOX, boxTooTall, checkPinned, fetchPinned, MAX_BYTES } from "@/lib/scan";
import { Button } from "./ui/button";

/** Scans on these hosts load by themselves; any other address is contacted only when the visitor asks for it. */
const AUTO_LOAD = ["pagescribe-scans.vercel.app"];

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

export function boxProblem(box: Box, page: { width: number; height: number }): string | null {
  const [, , w, h] = box;
  if (w < MIN_BOX.w || h < MIN_BOX.h) return "Draw a larger box, around the whole quote.";
  if (boxTooTall(h, page.height)) return "The box is taller than 30% of the page. Draw it around one or two lines.";
  return null;
}

interface Props {
  url: string;
  sha256: string;
  /** Boxes to show, e.g. the one a dispute used. */
  marks?: Box[];
  /** Turns drawing on. Boxes are in page pixels. */
  box?: Box | null;
  onBox?: (box: Box | null, problem: string | null) => void;
}

/** The pinned scan: only bytes with the SHA-256 stored in the contract are ever shown. */
export function ScanViewer({ url, sha256, marks = [], box, onBox }: Props) {
  const host = hostOf(url);
  const [wanted, setWanted] = useState(false);
  const [src, setSrc] = useState("");
  const [problem, setProblem] = useState("");
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const from = useRef<[number, number] | null>(null);
  const load = wanted || AUTO_LOAD.includes(host);

  useEffect(() => {
    if (!load) return;
    const ctrl = new AbortController();
    setProblem("");
    fetchPinned(url, sha256, ctrl.signal)
      .then((blob) => !ctrl.signal.aborted && setSrc(URL.createObjectURL(blob)))
      .catch((err) => !ctrl.signal.aborted && setProblem(err.message));
    return () => ctrl.abort();
  }, [load, url, sha256]);

  useEffect(() => () => void (src && URL.revokeObjectURL(src)), [src]);

  const openFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > MAX_BYTES) throw new Error("the file is larger than 4 MB");
      setSrc(URL.createObjectURL(await checkPinned(new Uint8Array(await file.arrayBuffer()), sha256)));
      setProblem("");
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  };

  const point = (e: PointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
    return [clamp(((e.clientX - r.left) / r.width) * size!.width, size!.width), clamp(((e.clientY - r.top) / r.height) * size!.height, size!.height)];
  };
  const draw = (e: PointerEvent<HTMLElement>) => {
    if (!from.current || !onBox || !size) return;
    const [x, y] = point(e);
    const [x0, y0] = from.current;
    const next: Box = [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)];
    onBox(next, boxProblem(next, size));
  };

  if (!src) {
    return (
      <div className="space-y-3 rounded-lg border border-border bg-card p-5 text-sm">
        {problem ? (
          <p role="alert" className="text-destructive">The scan is not shown: {problem}.</p>
        ) : load ? (
          <p className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" /> Loading the scan and checking its SHA-256…
          </p>
        ) : (
          <p>
            This scan is hosted on <strong className="break-all">{host}</strong>. Loading it shows that site your IP address.
          </p>
        )}
        {!load && (
          <Button size="sm" onClick={() => setWanted(true)}>
            Load the scan
          </Button>
        )}
        {(problem || !load) && (
          <label className="block">
            <span className="mb-1 block text-muted-foreground">Or open your own copy; only the exact pinned file is accepted.</span>
            <input type="file" accept="image/png" onChange={(e) => openFile(e.target.files?.[0])} />
          </label>
        )}
      </div>
    );
  }

  const outline = (b: Box, cls: string, key: string) =>
    size && (
      <span
        key={key}
        className={`pointer-events-none absolute border-2 ${cls}`}
        style={{
          left: `${(b[0] / size.width) * 100}%`,
          top: `${(b[1] / size.height) * 100}%`,
          width: `${(b[2] / size.width) * 100}%`,
          height: `${(b[3] / size.height) * 100}%`,
        }}
      />
    );

  return (
    <figure className="space-y-2">
      <div className="max-h-[78vh] overflow-auto rounded-lg border border-border bg-muted">
        <div
          className={`relative select-none ${onBox ? "cursor-crosshair touch-none" : ""}`}
          style={{ width: zoomed && size ? size.width : "100%" }}
          onPointerDown={(e) => {
            if (!onBox || !size || e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            from.current = point(e);
            onBox(null, null);
          }}
          onPointerMove={draw}
          onPointerUp={(e) => {
            draw(e);
            from.current = null;
          }}
          onPointerCancel={() => (from.current = null)}
        >
          {/* A blob whose hash was just checked; next/image has nothing to add. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt="Scan of the manuscript page"
            draggable={false}
            className="block h-auto w-full max-w-none"
            onLoad={(e) => setSize({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          />
          {marks.map((b, i) => outline(b, "border-[#1F6F64]", `m${i}`))}
          {box && outline(box, "border-[#A93226] bg-[#A93226]/10", "box")}
        </div>
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-4 text-accent" />
          Matches the pinned SHA-256{size ? `, ${size.width} × ${size.height} pixels` : ""}
        </span>
        <Button size="sm" variant="secondary" onClick={() => setZoomed(!zoomed)}>
          {zoomed ? <ZoomOut /> : <ZoomIn />}
          {zoomed ? "Fit to width" : "Full size"}
        </Button>
      </figcaption>
      {onBox && <BoxInputs box={box ?? null} size={size} onBox={onBox} />}
    </figure>
  );
}

/** The same box as numbers, for anyone who cannot draw it. */
function BoxInputs({ box, size, onBox }: { box: Box | null; size: { width: number; height: number } | null; onBox: NonNullable<Props["onBox"]> }) {
  const values: Box = box ?? [0, 0, 0, 0];
  return (
    <fieldset className="grid grid-cols-4 gap-2 text-sm" disabled={!size}>
      <legend className="mb-1 text-muted-foreground">Box in page pixels: drag on the scan, or type it</legend>
      {(["Left", "Top", "Width", "Height"] as const).map((label, i) => (
        <label key={label}>
          {label}
          <input
            className="field"
            type="number"
            min={0}
            value={values[i]}
            onChange={(e) => {
              if (!size) return;
              const next = [...values] as Box;
              next[i] = Math.max(0, Math.floor(Number(e.target.value) || 0));
              const outside = next[0] + next[2] > size.width || next[1] + next[3] > size.height;
              onBox(next, outside ? "The box reaches outside the page." : boxProblem(next, size));
            }}
          />
        </label>
      ))}
    </fieldset>
  );
}
