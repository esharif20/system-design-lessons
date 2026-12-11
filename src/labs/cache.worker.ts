// Runs the cache lab off the page's thread and times it there.
import { runCache, type CacheInput, type CacheResult } from "./cache";

export type CacheReply = { rows: (CacheResult & { input: CacheInput; ms: number })[] } | { error: string };

self.onmessage = (e: MessageEvent<CacheInput[]>) => {
  try {
    const rows = e.data.map((input) => {
      const t = performance.now();
      const result = runCache(input);
      return { ...result, input, ms: performance.now() - t };
    });
    self.postMessage({ rows } satisfies CacheReply);
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : "The run failed." } satisfies CacheReply);
  }
};
