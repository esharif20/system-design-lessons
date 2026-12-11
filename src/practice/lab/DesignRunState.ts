"use client";
// One design-run Worker per panel; only the newest request's reply is kept. The run always ends: a
// reply, an error the Worker posts, a Worker that dies, or a watchdog when nothing arrives for
// STALL_MS. Where there is no Worker (tests, very old browsers) the run happens on the page.
import { useCallback, useEffect, useRef, useState } from "react";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { runForReal, type DesignRun, type RunOptions } from "@/src/labs/design/run";
import type { DesignReply, DesignRequest } from "@/src/labs/design/run.worker";

export type DesignRunState = { status: "idle" | "done" } | { status: "running"; progress: number } | { status: "error"; message: string };

export const DEAD = "Your browser stopped the run before it finished. It needs about 50 MB of memory and a second or two of work; try again, or use a computer.";
export const STALLED = "The run stopped answering, so it was cancelled. Try again.";
// The walk reports progress about twenty times and the simulator runs in well under a second each,
// so a quarter of a minute with no message at all means the Worker is gone.
export const STALL_MS = 15_000;

type Args = { graph: DesignGraph; testCase: TestCase; seed: number; opts: Omit<RunOptions, "onProgress"> };

export function useDesignRun(stallMs = STALL_MS) {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const last = useRef<Args | null>(null);
  const watchdog = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [state, setState] = useState<DesignRunState>({ status: "idle" });
  const [run, setRun] = useState<DesignRun | null>(null);

  const drop = () => {
    worker.current?.terminate();
    // Cleared too, so the next run makes a new Worker: React's dev double mount terminates the first
    // one, and posting to a terminated Worker is silently lost.
    worker.current = null;
  };
  useEffect(() => () => {
    clearTimeout(watchdog.current);
    latest.current++;
    drop();
  }, []);

  const fail = useCallback((id: number, message: string) => {
    if (id !== latest.current) return;
    clearTimeout(watchdog.current);
    setState({ status: "error", message });
  }, []);

  const go = useCallback((args: Args) => {
    const id = ++latest.current;
    last.current = args;
    setState({ status: "running", progress: 0 });
    const done = (r: DesignRun) => {
      if (id !== latest.current) return;
      clearTimeout(watchdog.current);
      setRun(r);
      setState({ status: "done" });
    };
    const arm = () => {
      clearTimeout(watchdog.current);
      watchdog.current = setTimeout(() => {
        drop();
        fail(id, STALLED);
      }, stallMs);
    };
    const { graph, testCase, seed, opts } = args;
    if (typeof Worker === "undefined") {
      setTimeout(() => {
        try {
          done(runForReal(graph, testCase, seed, opts));
        } catch (err) {
          fail(id, err instanceof Error ? err.message : "The run failed.");
        }
      }, 0);
      return;
    }
    try {
      if (!worker.current) {
        const w = new Worker(new URL("../../labs/design/run.worker.ts", import.meta.url), { type: "module" });
        w.onerror = (e) => {
          e.preventDefault?.();
          drop();
          fail(latest.current, DEAD);
        };
        w.onmessageerror = () => fail(latest.current, DEAD);
        worker.current = w;
      }
      worker.current.onmessage = (e: MessageEvent<DesignReply>) => {
        if (e.data.id !== latest.current) return;
        if ("progress" in e.data) {
          arm();
          setState({ status: "running", progress: e.data.progress });
        } else if ("error" in e.data) fail(id, `The run failed: ${e.data.error}`);
        else done(e.data.run);
      };
      arm();
      worker.current.postMessage({ id, graph, testCase, seed, opts } satisfies DesignRequest);
    } catch {
      drop();
      fail(id, DEAD);
    }
  }, [fail, stallMs]);

  const start = useCallback((graph: DesignGraph, testCase: TestCase, seed: number, opts: Omit<RunOptions, "onProgress">) => go({ graph, testCase, seed, opts }), [go]);
  const retry = useCallback(() => {
    if (!last.current) return;
    drop();
    go(last.current);
  }, [go]);

  return { state, run, start, retry };
}
