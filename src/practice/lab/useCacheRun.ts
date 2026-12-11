"use client";
// One cache Worker per panel. Only the newest request's reply is kept, so dragging the size slider
// never shows a stale run. If the Worker dies (a phone short of memory), the panel says so plainly.
import { useCallback, useEffect, useRef, useState } from "react";
import type { CacheInput, CacheResult, CacheTrace } from "@/src/labs/cache";
import type { CacheReply, CacheRequest } from "@/src/labs/cache.worker";

export type CacheRun = { input: CacheInput; trace: CacheTrace; others: { input: CacheInput; result: CacheResult }[]; ms: number };
export type CacheRunState = { status: "idle" | "running" | "done" } | { status: "error" | "dead"; message: string };

export const DEAD = "This device stopped the lab before it finished. It needs a little memory and a few hundred milliseconds of work; a computer will run it.";

export function useCacheRun(points = 60) {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const [state, setState] = useState<CacheRunState>({ status: "idle" });
  const [run, setRun] = useState<CacheRun | null>(null);

  // Cleared too: React's dev double mount runs this before the real mount, and a terminated Worker
  // silently drops what it is sent, so the next run must make a new one.
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  const start = useCallback(
    (runs: CacheInput[]) => {
      const id = ++latest.current;
      setState({ status: "running" });
      try {
        if (!worker.current) {
          const w = new Worker(new URL("../../labs/cache.worker.ts", import.meta.url), { type: "module" });
          w.onerror = () => {
            w.terminate();
            worker.current = null;
            setState({ status: "dead", message: DEAD });
          };
          worker.current = w;
        }
        worker.current.onmessage = (e: MessageEvent<CacheReply>) => {
          if (e.data.id !== latest.current) return;
          if ("error" in e.data) return setState({ status: "error", message: e.data.error });
          const { trace, others, ms } = e.data;
          setRun({ input: runs[0], trace, others: others.map((result, i) => ({ input: runs[i + 1], result })), ms });
          setState({ status: "done" });
        };
        worker.current.postMessage({ id, runs, points } satisfies CacheRequest);
      } catch {
        setState({ status: "dead", message: DEAD });
      }
    },
    [points],
  );

  return { state, run, start };
}
