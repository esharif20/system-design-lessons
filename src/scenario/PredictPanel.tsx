"use client";
// "Predict, then run" (GH-58): two quick guesses before a run, then the guess against the result.
// Predicting before you look, then explaining the gap, is the cheapest well-evidenced learning step
// (.tsf/research/adaptive-learning.md). Never graded; a skip only means no comparison.
import { useId, useState } from "react";
import { bigMiss, ms, msToSlider, sliderToMs, type LocalPrediction } from "./runs";

export type Guess = { nodeId: string; p99Ms: number };

export function PredictPanel({ nodes, op, title, onDone }: { nodes: { id: string; label: string }[]; op: string; title?: string; onDone: (guess: Guess | null) => void }) {
  const id = useId();
  const [nodeId, setNodeId] = useState("");
  const [t, setT] = useState(msToSlider(100));
  const p99 = sliderToMs(t);
  const opName = op.replaceAll("_", " ");
  return (
    <form
      aria-labelledby={`${id}-h`}
      className="mt-3 border border-[#004add] bg-[#004add]/[0.03] p-3"
      onSubmit={(e) => { e.preventDefault(); if (nodeId) onDone({ nodeId, p99Ms: p99 }); }}
    >
      <h3 id={`${id}-h`} className="text-sm font-semibold">{title ?? "Before you run it: two quick guesses"}</h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span>Where will it strain first?</span>
          <select required value={nodeId} onChange={(e) => setNodeId(e.target.value)} className="min-h-11 w-full border border-neutral-300 bg-white px-2 text-base sm:min-h-9 sm:text-sm">
            <option value="" disabled>Pick a part of your board</option>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>p99 for {opName}: <output className="whitespace-nowrap font-mono tabular-nums">{ms(p99)}</output></span>
          <input
            type="range" min={0} max={1} step={0.005} value={t} onChange={(e) => setT(Number(e.target.value))}
            aria-valuetext={ms(p99)}
            className="min-h-11 w-full accent-[#004add] sm:min-h-9"
          />
          <span className="flex justify-between text-xs text-neutral-600" aria-hidden><span>1 ms</span><span>100 ms</span><span>10 s</span></span>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="submit" disabled={!nodeId} className="min-h-11 bg-[#004add] px-4 text-sm text-white disabled:opacity-50 sm:min-h-9">Run with my guess</button>
        <button type="button" onClick={() => onDone(null)} className="min-h-11 border border-neutral-300 bg-white px-4 text-sm text-[#004add] sm:min-h-9">Skip</button>
      </div>
      <p className="mt-2 text-xs text-neutral-600">Nothing is marked. Skipping is fine; you just get no comparison.</p>
    </form>
  );
}

// One compact row above the results: the guess against the run. On a big miss it asks why, and keeps
// the answer in this browser only.
export function GuessRow({ p, labelOf, onWhy }: { p: LocalPrediction; labelOf: (id: string) => string; onWhy: (why: string) => void }) {
  const id = useId();
  const [why, setWhy] = useState(p.why ?? "");
  if (p.skipped || !p.guess || !p.actual) return null;
  const nodeRight = p.guess.nodeId === p.actual.nodeId;
  return (
    <div className="mb-2 border border-neutral-300 bg-neutral-50 px-3 py-2 text-[13px] sm:text-sm" aria-label="Your guess against the run" role="group">
      <p>
        You guessed <span className="whitespace-nowrap font-mono tabular-nums">{ms(p.guess.p99Ms)}</span> for {p.op.replaceAll("_", " ")} p99; it was <span className="whitespace-nowrap font-mono tabular-nums">{ms(p.actual.p99Ms)}</span>.{" "}
        {nodeRight ? <>You picked {labelOf(p.actual.nodeId)}, and it was the busiest.</> : <>You picked {labelOf(p.guess.nodeId)}; the busiest was {labelOf(p.actual.nodeId)}.</>}
      </p>
      {bigMiss(p) && (
        <label htmlFor={id} className="mt-2 flex flex-col gap-1">
          <span className="font-medium">Why was it different?</span>
          <textarea
            id={id} rows={2} maxLength={500} value={why}
            onChange={(e) => setWhy(e.target.value)} onBlur={() => onWhy(why)}
            placeholder="A sentence is enough. It stays in this browser."
            className="w-full border border-neutral-300 bg-white px-2 py-1 text-base sm:text-sm"
          />
        </label>
      )}
    </div>
  );
}
