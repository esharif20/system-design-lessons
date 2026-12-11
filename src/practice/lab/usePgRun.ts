"use client";
// One PGlite Worker per panel, started only when the learner presses the load button.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Explained } from "@/src/labs/pg";
import type { PgReply, PgRequest } from "@/src/labs/pg.worker";
import { DEAD } from "./useCacheRun";

export type PgState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; ms: number } // click to a table that answers, measured on the page
  | { status: "error" | "dead"; message: string };

export type PgRun = { indexes: string[]; explained: Explained; indexMs: number };
type Ask = Omit<Extract<PgRequest, { type: "open" }>, "id"> | Omit<Extract<PgRequest, { type: "run" }>, "id">;

export function usePgRun() {
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  const [state, setState] = useState<PgState>({ status: "idle" });
  const [run, setRun] = useState<PgRun | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const send = useCallback((ask: Ask, onReply: (r: PgReply) => void) => {
    const id = ++latest.current;
    try {
      if (!worker.current) {
        const w = new Worker(new URL("../../labs/pg.worker.ts", import.meta.url), { type: "module" });
        w.onerror = () => {
          w.terminate();
          worker.current = null;
          setRunning(false);
          setState({ status: "dead", message: DEAD });
        };
        worker.current = w;
      }
      worker.current.onmessage = (e: MessageEvent<PgReply>) => {
        if (e.data.id === latest.current) onReply(e.data);
      };
      worker.current.postMessage({ ...ask, id } as PgRequest);
    } catch {
      setState({ status: "dead", message: DEAD });
    }
  }, []);

  const open = useCallback(
    (table: string, rows: number) => {
      setState({ status: "loading" });
      setRun(null);
      const t = performance.now();
      send({ type: "open", table, rows }, (r) => {
        if (r.type === "ready") setState({ status: "ready", ms: performance.now() - t });
        else if (r.type === "error") setState({ status: "error", message: r.error });
      });
    },
    [send],
  );

  const explain = useCallback(
    (table: string, query: string, indexes: string[]) => {
      setRunning(true);
      setError(null);
      send({ type: "run", table, query, indexes }, (r) => {
        setRunning(false);
        if (r.type === "plan") setRun({ indexes, explained: r.explained, indexMs: r.indexMs });
        else if (r.type === "error") setError(r.error);
      });
    },
    [send],
  );

  return { state, run, running, error, open, explain };
}
