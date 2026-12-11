"use client";
// One LSM Worker per panel; only the newest request's reply is kept.
import { useCallback, useEffect, useRef, useState } from "react";
import type { LsmConfig, LsmResult, LsmWorkload } from "@/src/labs/lsm";
import type { LsmReply, LsmRequest } from "@/src/labs/lsm.worker";
import { DEAD } from "./useCacheRun";

export type LsmRun = { config: LsmConfig; result: LsmResult };
export type LsmState = { status: "idle" | "running" | "done" } | { status: "error" | "dead"; message: string };

export function useLsmRun(points = 40) {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const [state, setState] = useState<LsmState>({ status: "idle" });
  const [run, setRun] = useState<LsmRun | null>(null);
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
    (config: LsmConfig, workload: LsmWorkload) => {
      const id = ++latest.current;
      setState({ status: "running" });
      try {
        if (!worker.current) {
          const w = new Worker(new URL("../../labs/lsm.worker.ts", import.meta.url), { type: "module" });
          w.onerror = () => {
            w.terminate();
            worker.current = null;
            setState({ status: "dead", message: DEAD });
          };
          worker.current = w;
        }
        worker.current.onmessage = (e: MessageEvent<LsmReply>) => {
          if (e.data.id !== latest.current) return;
          if ("error" in e.data) return setState({ status: "error", message: e.data.error });
          setRun({ config, result: e.data.result });
          setState({ status: "done" });
        };
        worker.current.postMessage({ id, config, workload, points } satisfies LsmRequest);
      } catch {
        setState({ status: "dead", message: DEAD });
      }
    },
    [points],
  );
  return { state, run, start };
}
