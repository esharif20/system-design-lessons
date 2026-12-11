// Runs "Run for real" off the page's thread: 100,000 requests through the board's engines, then the
// simulator twice.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { runForReal, type DesignRun, type RunOptions } from "./run";

export type DesignRequest = { id: number; graph: DesignGraph; testCase: TestCase; seed: number; opts: RunOptions };
export type DesignReply = { id: number; run: DesignRun; ms: number } | { id: number; error: string };

self.onmessage = (e: MessageEvent<DesignRequest>) => {
  const { id, graph, testCase, seed, opts } = e.data;
  try {
    const t = performance.now();
    const run = runForReal(graph, testCase, seed, opts);
    self.postMessage({ id, run, ms: performance.now() - t } satisfies DesignReply);
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : "The run failed." } satisfies DesignReply);
  }
};
