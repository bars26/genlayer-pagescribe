// The browser's PNG writer against the contract's own reader. Run: node --test test/*.test.mjs (Node 22.18+).
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { checkPinned, greyPng, plainGreySize, sha256Hex } from "../lib/scan.ts";

function pixels(w, h, at) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out.set(at(x, y), (y * w + x) * 4);
  return out;
}

test("Python's zlib and PNG rules read back exactly the grey rows", async () => {
  const [w, h] = [37, 23];
  const png = await greyPng(pixels(w, h, (x, y) => [(x * 7 + y * 11) % 256, (x * 7 + y * 11) % 256, (x * 7 + y * 11) % 256, 255]), w, h);
  const dir = mkdtempSync(join(tmpdir(), "pagescribe-"));
  try {
    const file = join(dir, "page.png");
    writeFileSync(file, png);
    const py = `
import sys, zlib
b = open(sys.argv[1], "rb").read()
assert b[:8] == b"\\x89PNG\\r\\n\\x1a\\n"
i, idat, kinds = 8, b"", []
while i < len(b):
    n = int.from_bytes(b[i:i+4], "big"); kind, data = b[i+4:i+8], b[i+8:i+8+n]
    assert zlib.crc32(kind + data) == int.from_bytes(b[i+8+n:i+12+n], "big")
    kinds.append(kind)
    if kind == b"IHDR": head = data
    if kind == b"IDAT": idat += data
    i += 12 + n
assert kinds == [b"IHDR", b"IDAT", b"IEND"] and head[8:] == b"\\x08\\x00\\x00\\x00\\x00"
w, h = int.from_bytes(head[:4], "big"), int.from_bytes(head[4:8], "big")
raw = zlib.decompress(idat)
assert raw == b"".join(b"\\0" + bytes((x*7 + y*11) % 256 for x in range(w)) for y in range(h))
print(w, h)`;
    assert.equal(execFileSync("python3", ["-I", "-c", py, file], { encoding: "utf8" }).trim(), "37 23");
  } finally {
    rmSync(dir, { recursive: true });
  }
  assert.deepEqual(plainGreySize(png), { width: 37, height: 23 });
});

test("transparent pixels become white", async () => {
  const a = await greyPng(pixels(4, 4, () => [0, 0, 0, 0]), 4, 4);
  const b = await greyPng(pixels(4, 4, () => [255, 255, 255, 255]), 4, 4);
  assert.deepEqual(a, b);
});

test("only the pinned bytes are shown, and only as a plain grey PNG", async () => {
  const png = await greyPng(pixels(4, 4, () => [9, 9, 9, 255]), 4, 4);
  assert.equal((await checkPinned(png, await sha256Hex(png))).type, "image/png");
  await assert.rejects(checkPinned(png, "0".repeat(64)), /not the scan pinned/);
  const other = new TextEncoder().encode("<svg onload=alert(1)>");
  await assert.rejects(checkPinned(other, await sha256Hex(other)), /not a plain grey PNG/);
  await assert.rejects(greyPng([1, 2, 3], 4, 4), /does not match/);
});
