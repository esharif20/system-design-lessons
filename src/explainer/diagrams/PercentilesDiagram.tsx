"use client";

import { useMemo, useState } from "react";
import { markersOf, percentile, percentilesRun, revealed } from "../model";
import { Readout, fmtMs, useReplay } from "../controls";

const W = 560;
const H = 180;
const MARKS = [["p50Ms", "p50", "#15803d"], ["p95Ms", "p95", "#9a6700"], ["p99Ms", "p99", "#c2410c"]] as const;

// Step "sorted": the book's recorded response times, sorted, filling in from fastest to slowest.
export function SortedDiagram({ times }: { times: number[] }) {
  const t = useReplay("sorted", 1400);
  const sorted = useMemo(() => [...times].sort((a, b) => a - b), [times]);
  const max = sorted[sorted.length - 1];
  const bw = W / sorted.length;
  const marks = MARKS.map(([, name, colour], i) => ({ name, colour, v: percentile(times, [50, 95, 99][i]) }));
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="One hundred response times sorted from fastest to slowest">
        {sorted.map((v, i) => (
          <rect key={i} x={i * bw + 0.5} width={bw - 1} y={H - (v / max) * (H - 10) * Math.min(1, Math.max(0, t * 1.4 - i / sorted.length * 0.4))} height={(v / max) * (H - 10) * Math.min(1, Math.max(0, t * 1.4 - i / sorted.length * 0.4))} fill={v >= marks[2].v ? "#c2410c" : "#004add"} />
        ))}
      </svg>
      <div className="grid grid-cols-4 gap-3">
        <Readout label="mean" value={fmtMs(mean)} />
        {marks.map((m) => <Readout key={m.name} label={m.name} value={fmtMs(m.v)} />)}
      </div>
    </div>
  );
}

// Steps "histogram" and "slow": a finished simulator run replayed into a histogram.
export function HistogramDiagram({ allowSlow }: { allowSlow: boolean }) {
  const [slow, setSlow] = useState(allowSlow);
  const run = useMemo(() => percentilesRun(allowSlow && slow), [allowSlow, slow]);
  const base = useMemo(() => (allowSlow ? percentilesRun(false) : run), [allowSlow, run]);
  const t = useReplay(`${allowSlow}-${slow}`, 1600);
  const h = run.ops.read.histogram;
  const m = markersOf(run);
  const b = markersOf(base);
  const maxMs = h.binEdgesMs[h.binEdgesMs.length - 1];
  const x = (ms: number) => (Math.min(ms, maxMs) / maxMs) * W;
  const counts = revealed(h, t);
  const top = Math.max(...h.counts, 1);
  const bw = W / h.counts.length;
  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="w-full" role="img" aria-label="Histogram of response times from a simulator run, with p50, p95 and p99 marked">
        {counts.map((c, i) => <rect key={i} x={i * bw + 0.5} width={bw - 1} y={H - (c / top) * (H - 10)} height={(c / top) * (H - 10)} fill="#004add" />)}
        {allowSlow && slow && <line x1={x(b.p99Ms)} x2={x(b.p99Ms)} y1={0} y2={H} stroke="#a3b1c6" strokeDasharray="3 3" />}
        {MARKS.map(([key, name, colour]) => (
          <g key={name} style={{ opacity: t > 0.9 ? 1 : 0, transition: "opacity 200ms" }}>
            <line x1={x(m[key])} x2={x(m[key])} y1={0} y2={H} stroke={colour} strokeWidth={2} />
            <text x={Math.min(x(m[key]) + 4, W - 24)} y={12} fontSize={11} fill={colour} fontFamily="var(--font-jetbrains-mono), monospace">{name}</text>
          </g>
        ))}
        <line x1={0} x2={W} y1={H} y2={H} stroke="#14181f" />
      </svg>
      <div className="grid grid-cols-4 gap-3">
        <Readout label="mean" value={fmtMs(m.meanMs)} />
        <Readout label="p50" value={fmtMs(m.p50Ms)} />
        <Readout label="p95" value={fmtMs(m.p95Ms)} />
        <Readout label="p99" value={fmtMs(m.p99Ms)} tone={allowSlow && slow ? "bad" : undefined} />
      </div>
      {allowSlow && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} className="accent-[#004add]" />
          A slow backend call: four times slower for 0.4 s of the run
        </label>
      )}
    </div>
  );
}
