"use client";
// "Predict, then run" (GH-58) in the workspace: before the first run of each design, two guesses
// (where it strains first, and the p99) asked in the results drawer. Never marked; skipping is fine.
import { useId, useState } from "react";
import { ms, msToSlider, sliderToMs } from "@/src/scenario/runs";
import type { Guess } from "@/src/scenario/PredictPanel";

export function GuessPanel({ nodes, op, onDone }: { nodes: { id: string; label: string }[]; op: string; onDone: (g: Guess | null) => void }) {
  const id = useId();
  const [nodeId, setNodeId] = useState("");
  const [t, setT] = useState(msToSlider(100));
  const p99 = sliderToMs(t);
  return (
    <form aria-labelledby={`${id}-h`} className="grid gap-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); if (nodeId) onDone({ nodeId, p99Ms: p99 }); }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-h`} className="t-title">Before it runs: two guesses</h2>
        <p className="t-caption">Nothing is marked. Skip if you like.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <fieldset className="grid gap-1.5">
          <legend className="t-ui mb-1.5">Where will it strain first?</legend>
          <div role="radiogroup" aria-label="Where will it strain first?" className="flex flex-wrap gap-1.5">
            {nodes.map((n) => (
              <button key={n.id} type="button" role="radio" aria-checked={nodeId === n.id} onClick={() => setNodeId(n.id)}
                className={`min-h-9 rounded-full border px-3 text-sm transition-colors duration-150 pointer-coarse:min-h-11 motion-reduce:transition-none ${nodeId === n.id ? "border-accent bg-(--accent-tint) font-medium text-accent" : "border-grid-major text-ink hover:border-ink"}`}>
                {n.label}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="grid gap-1">
          <span className="t-ui">p99 for {op.replaceAll("_", " ")}: <output className="num font-semibold">{ms(p99)}</output></span>
          <input type="range" min={0} max={1} step={0.005} value={t} onChange={(e) => setT(Number(e.target.value))} aria-valuetext={ms(p99)} className="min-h-9 w-full accent-[#004add] pointer-coarse:min-h-11" />
          <span className="t-caption flex justify-between" aria-hidden><span>1 ms</span><span>100 ms</span><span>10 s</span></span>
        </label>
      </div>
      <div className="flex gap-3">
        <button type="submit" disabled={!nodeId} className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50">Run with my guess</button>
        <button type="button" onClick={() => onDone(null)} className="min-h-11 rounded-lg border border-grid-major px-4 text-sm font-medium text-ink hover:border-ink">Skip</button>
      </div>
    </form>
  );
}
