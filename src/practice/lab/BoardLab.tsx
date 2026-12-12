"use client";
// "Run it for real" for a cache on a problem's board. The button sits under the inspector; the lab
// opens in a dialog wide enough for its chart. "Use measured" writes the measured rate (and the size
// that produced it) onto the node, so the next simulator run uses it; the label stays until the
// learner goes back to the rate the problem states.
import { useEffect, useRef, useState } from "react";
import type { GraphNode, Problem } from "@/src/contracts";
import type { CacheInput } from "@/src/labs/cache";
import { isMeasured, labInput, markMeasured, modelHitRate, pct, useMeasured, type CacheTraffic } from "@/src/labs/measured";
import { CacheLab } from "./CacheLab";

// Problems that say nothing about their keys get the spike's stream: 100,000 keys, Zipf s = 1.
export const DEFAULT_TRAFFIC: CacheTraffic = { keyspace: 100_000, skew: 1 };
export const trafficOf = (problem: Pick<Problem, "lab">): CacheTraffic => problem.lab?.cache ?? DEFAULT_TRAFFIC;

const storage = () => (typeof window === "undefined" ? null : window.localStorage);

export function CacheLabButton({ problem, node, board, seed = 1, onParams }: { problem: Pick<Problem, "lab">; node: GraphNode; board: string; seed?: number; onParams: (params: Record<string, number>) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [measured, setMeasured] = useState(false);
  const traffic = trafficOf(problem);
  const start = labInput(traffic, node, seed);

  useEffect(() => {
    const s = storage();
    setMeasured(s ? isMeasured(s, board, node) : false);
  }, [board, node]);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);

  const use = (run: CacheInput, rate: number) => {
    const s = storage();
    if (s) markMeasured(s, board, node.id, rate);
    onParams(useMeasured(node.params, run, rate));
    setMeasured(true);
    setOpen(false);
  };

  const unmeasure = () => {
    const { hitRate: _measured, ...rest } = node.params;
    void _measured;
    onParams(rest);
  };

  if (node.type !== "cache") return null;
  return (
    <div className="mt-4 border-t border-grid-major pt-4">
      {measured && (
        <p className="t-caption mb-2">
          <span className="me-1.5 rounded bg-accent/10 px-1.5 py-0.5 font-medium text-accent">measured</span>
          Hit rate {pct(modelHitRate(node))} from a lab run.{" "}
          <button type="button" onClick={unmeasure} className="text-accent underline underline-offset-2">Go back to the usual rate</button>
        </p>
      )}
      <button type="button" onClick={() => setOpen(true)} className="min-h-11 w-full rounded-lg border border-accent px-3 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-paper">
        Run it for real
      </button>
      <p className="t-caption mt-1.5">Replays {traffic.keyspace.toLocaleString("en-GB")} keys through a real cache in your browser.</p>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="Cache lab"
        className="m-auto w-[min(64rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto overscroll-contain rounded-[12px] bg-transparent p-0 backdrop:bg-ink/40 transition-[opacity,translate] duration-200 ease-[var(--ease-out)] starting:open:translate-y-3 starting:open:opacity-0 motion-reduce:transition-none"
      >
        {open && (
          <CacheLab traffic={traffic} seed={seed} initial={{ capacity: start.capacity, policy: start.policy }} modelRate={modelHitRate(node)} onUseMeasured={use} onClose={() => setOpen(false)} stickyFooter />
        )}
      </dialog>
    </div>
  );
}
