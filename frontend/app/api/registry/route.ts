import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { readJobs, readPage, readPages, type ReadFn } from "@/lib/contracts/read";
import { currentNetwork, hasContract } from "@/lib/network";

/**
 * Contract reads, cached at the CDN.
 *
 * GenLayer Studio limits each IP to 30 contract reads and sends per minute. Reading here instead of in the visitor's
 * browser keeps that budget free for the visitor's own transactions. Each request makes at most three view calls and
 * returns one slice of at most 25 items.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FRESH = { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=45" };
const NO_STORE = { "Cache-Control": "no-store" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function timeLimit<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("GenLayer Studio did not answer in time")), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export async function GET(request: Request) {
  if (!hasContract()) return Response.json({ error: "The contract address is not configured." }, { status: 503, headers: NO_STORE });
  const q = new URL(request.url).searchParams;
  const [job, page] = [q.get("job"), q.get("page")];
  const rawStart = q.get("start") ?? "0";
  if (!/^\d{1,6}$/.test(rawStart) || (job && !/^job_\d{1,9}$/.test(job)) || (page && !/^page_\d{1,9}$/.test(page))) {
    return Response.json({ error: "Bad request" }, { status: 400, headers: NO_STORE });
  }
  const start = Number(rawStart);
  const { contract, rpc } = currentNetwork();
  const client: any = createClient({ chain: studionet, endpoint: rpc } as any);
  const read: ReadFn = async (functionName, args) => {
    for (let attempt = 0; ; attempt++) {
      try {
        return String(await timeLimit(client.readContract({ address: contract, functionName, args }), 12_000));
      } catch (err) {
        if (attempt === 1) throw err;
        await sleep(1500);
      }
    }
  };
  try {
    const data = page ? await readPage(read, page, start) : job ? await readPages(read, job, start) : await readJobs(read, start);
    return Response.json({ ...data, fetchedAt: new Date().toISOString() }, { headers: FRESH });
  } catch (err) {
    console.error("registry read failed:", err);
    return Response.json({ error: "GenLayer Studio could not be read right now." }, { status: 503, headers: NO_STORE });
  }
}
