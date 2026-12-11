// Runs cache labs off the page's thread. The first run of a request is traced for the live view; the
// rest (the other policies, for comparison) return only their results.
import { traceCache, type CacheInput, type CacheResult, type CacheTrace } from "./cache";

export type CacheRequest = { id: number; runs: CacheInput[]; points: number };
export type CacheReply = { id: number; trace: CacheTrace; others: CacheResult[]; ms: number } | { id: number; error: string };

self.onmessage = (e: MessageEvent<CacheRequest>) => {
  const { id, runs, points } = e.data;
  try {
    const t = performance.now();
    const [first, ...rest] = runs;
    const trace = traceCache(first, points);
    const others = rest.map((input) => traceCache(input, 0).result);
    self.postMessage({ id, trace, others, ms: performance.now() - t } satisfies CacheReply);
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : "The run failed." } satisfies CacheReply);
  }
};
