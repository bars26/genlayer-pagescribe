/**
 * Scans in the browser: the plain grey PNG the contract reads, and the pinned-hash check.
 *
 * The contract opens scans itself (to cut lines out for disputes), so it only takes the simplest PNG: 8-bit grey, not
 * interlaced, filter 0 on every row. Photo tools do not write that, so `greyPng` does.
 */

export const MAX_BYTES = 4_000_000;
export const MAX_PIXELS = 4_000_000;
/** A box may be at most 30% of the page's height. */
export const boxTooTall = (h: number, pageHeight: number) => h * 10 > pageHeight * 3;
export const MIN_BOX = { w: 40, h: 16 };

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(kind: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = kind.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

async function deflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** RGBA pixels (as a canvas gives them) as the plain grey PNG the contract accepts. Transparent areas become white. */
export async function greyPng(rgba: ArrayLike<number>, width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  if (rgba.length !== width * height * 4) throw new Error("pixel data does not match the image size");
  const rows = new Uint8Array((width + 1) * height); // each row starts with its filter byte, 0
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const grey = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      const a = rgba[i + 3] / 255;
      rows[y * (width + 1) + 1 + x] = Math.round(grey * a + 255 * (1 - a));
    }
  }
  const head = new Uint8Array(13);
  new DataView(head.buffer).setUint32(0, width);
  new DataView(head.buffer).setUint32(4, height);
  head[8] = 8;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", await deflate(rows)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export async function sha256Hex(bytes: BufferSource): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Width and height if the file starts like a plain 8-bit grey PNG, else null. The contract also checks every row. */
export function plainGreySize(bytes: Uint8Array): { width: number; height: number } | null {
  const start = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];
  if (bytes.length < 29 || start.some((b, i) => bytes[i] !== b)) return null;
  if (bytes[24] !== 8 || bytes[25] || bytes[26] || bytes[27] || bytes[28]) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Read at most MAX_BYTES of a response, so a page's address cannot feed the browser an endless file. */
async function readCapped(res: Response): Promise<Uint8Array<ArrayBuffer>> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error("the address sent no file");
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("the file is larger than 4 MB");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export async function checkPinned(bytes: Uint8Array<ArrayBuffer>, sha256: string): Promise<Blob> {
  if ((await sha256Hex(bytes)) !== sha256) throw new Error("this file is not the scan pinned in the contract");
  const size = plainGreySize(bytes);
  if (!size || size.width * size.height > MAX_PIXELS) throw new Error("the pinned file is not a plain grey PNG of up to 4 million pixels");
  return new Blob([bytes], { type: "image/png" });
}

export async function fetchPinned(url: string, sha256: string, signal?: AbortSignal): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("the browser could not read the scan's address (it may not allow other sites to load it)");
  }
  if (!res.ok) throw new Error(`the scan's address answered HTTP ${res.status}`);
  return checkPinned(await readCapped(res), sha256);
}

export interface Converted {
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
  width: number;
  height: number;
  scaled: boolean;
}

/** Any image the browser can open, as a plain grey PNG within the contract's limits (scaled down if needed). */
export async function convertImage(file: Blob): Promise<Converted> {
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
    for (let attempt = 0; attempt < 6; attempt++, scale *= 0.85) {
      const width = Math.max(1, Math.floor(bitmap.width * scale));
      const height = Math.max(1, Math.floor(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("this browser cannot draw the image");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, width, height);
      const bytes = await greyPng(ctx.getImageData(0, 0, width, height).data, width, height);
      if (bytes.length <= MAX_BYTES) return { bytes, sha256: await sha256Hex(bytes), width, height, scaled: scale < 1 };
    }
    throw new Error("the image is still larger than 4 MB after scaling it down");
  } finally {
    bitmap.close();
  }
}
