import { LIST_LIMIT, type Dispute, type Job, type Page, type PageSummary, type Totals } from "./types";

/** One contract view call. Every PageScribe view the app uses returns a JSON string. */
export type ReadFn = (functionName: string, args: unknown[]) => Promise<string>;

export interface JobsView {
  total: number;
  jobs: Job[];
  totals: Totals;
}
export interface PagesView {
  job: Job;
  total: number;
  pages: PageSummary[];
}
export interface PageView {
  page: Page;
  job: Job;
  total: number;
  disputes: Dispute[];
}

/** The app's three reads, shared by the server route and the browser. Lists come in slices of at most 25. */
export async function readJobs(read: ReadFn, start: number): Promise<JobsView> {
  const list = JSON.parse(await read("list_jobs", [start, LIST_LIMIT]));
  return { ...list, totals: JSON.parse(await read("totals", [])) };
}

export async function readPages(read: ReadFn, jobId: string, start: number): Promise<PagesView> {
  const job: Job = JSON.parse(await read("get_job", [jobId]));
  return { job, ...JSON.parse(await read("list_pages", [jobId, start, LIST_LIMIT])) };
}

export async function readPage(read: ReadFn, pageId: string, start: number): Promise<PageView> {
  const page: Page = JSON.parse(await read("get_page", [pageId]));
  const job: Job = JSON.parse(await read("get_job", [page.job_id]));
  const list = page.n_disputes ? JSON.parse(await read("list_disputes", [pageId, start, LIST_LIMIT])) : { total: 0, disputes: [] };
  return { page, job, ...list };
}
