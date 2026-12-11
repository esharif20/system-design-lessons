"use client";
// One design-run Worker per panel; only the newest request's reply is kept. Where there is no Worker
// (tests, very old browsers) the run happens on the page after a frame, so the button still answers.
import { useCallback, useEffect, useRef, useState } from "react";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { runForReal, type DesignRun, type RunOptions } from "@/src/labs/design/run";
import type { DesignReply, DesignRequest } from "@/src/labs/design/run.worker";
import { DEAD } from "./useCacheRun";

export type DesignRunState = { status: "idle" | "running" | "done" } | { status: "error" | "dead"; message: string };

export function useDesignRun() {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const [state, setState] = useState<DesignRunState>({ status: "idle" });
  const [run, setRun] = useState<DesignRun | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const start = useCallback((graph: DesignGraph, testCase: TestCase, seed: number, opts: RunOptions) => {
    const id = ++latest.current;
    setState({ status: "running" });
    const done = (r: DesignRun) => {
      if (id !== latest.current) return;
      setRun(r);
      setState({ status: "done" });
    };
    if (typeof Worker === "undefined") {
      setTimeout(() => {
        try {
          done(runForReal(graph, testCase, seed, opts));
        } catch (err) {
          setState({ status: "error", message: err instanceof Error ? err.message : "The run failed." });
        }
      }, 0);
      return;
    }
    try {
      if (!worker.current) {
        const w = new Worker(new URL("../../labs/design/run.worker.ts", import.meta.url), { type: "module" });
        w.onerror = () => {
          w.terminate();
          worker.current = null;
          setState({ status: "dead", message: DEAD });
        };
        worker.current = w;
      }
      worker.current.onmessage = (e: MessageEvent<DesignReply>) => {
        if (e.data.id !== latest.current) return;
        if ("error" in e.data) return setState({ status: "error", message: e.data.error });
        done(e.data.run);
      };
      worker.current.postMessage({ id, graph, testCase, seed, opts } satisfies DesignRequest);
    } catch {
      setState({ status: "dead", message: DEAD });
    }
  }, []);

  return { state, run, start };
}
