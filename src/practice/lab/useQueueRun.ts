"use client";
// One queue Worker per panel; only the newest request's reply is kept.
import { useCallback, useEffect, useRef, useState } from "react";
import type { QueueEvent, QueueResult, QueueSettings } from "@/src/labs/queue";
import type { QueueReply, QueueRequest } from "@/src/labs/queue.worker";
import { DEAD } from "./useCacheRun";

export type QueueRun = { events: QueueEvent[]; result: QueueResult };

export function useQueueRun() {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<QueueRun | null>(null);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );

  const start = useCallback((settings: QueueSettings, events: QueueEvent[], seed: number, seconds: number) => {
    const id = ++latest.current;
    try {
      if (!worker.current) {
        const w = new Worker(new URL("../../labs/queue.worker.ts", import.meta.url), { type: "module" });
        w.onerror = () => {
          w.terminate();
          worker.current = null;
          setError(DEAD);
        };
        worker.current = w;
      }
      worker.current.onmessage = (e: MessageEvent<QueueReply>) => {
        if (e.data.id !== latest.current) return;
        if ("error" in e.data) return setError(e.data.error);
        setError(null);
        setRun({ events, result: e.data.result });
      };
      worker.current.postMessage({ id, settings, events, seed, seconds } satisfies QueueRequest);
    } catch {
      setError(DEAD);
    }
  }, []);
  return { error, run, start };
}
