"use client";
// The run as it played out (GH-96): one small chart per signal over simulated time, a dashed line
// at each target, the previous run as a grey ghost, and a scrubber that reads out every signal at
// one moment. Shaded spans are where a signal was over its target.
import { useId, useState } from "react";
import type { Invariant, Series } from "@/src/contracts";
import { clockLabel, fmt, overRuns, tracks, type Track } from "./timelineData";

type Mark = { atS: number; label: string };

export function Timeline({ series, previous, checks, op, start, marks = [] }: { series: Series; previous?: Series; checks?: Invariant[]; op?: string; start?: string; marks?: Mark[] }) {
  const ts = tracks(series, { previous, checks, op });
  const n = series.windows.length;
  const [at, setAt] = useState(() => peakIndex(ts[0]?.values ?? []));
  const id = useId();
  const w = series.windows[Math.min(at, n - 1)];
  if (!w) return null;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  return (
    <section aria-label="Timeline" className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <label htmlFor={id} className="text-neutral-600">
          Time <span className="font-mono tabular-nums text-neutral-900" data-testid="timeline-clock">{clockLabel(w.atS, start)}</span>
          <span className="text-neutral-500"> ({series.windowS} s window, {Math.round(w.rps)} req/s)</span>
        </label>
        {previous && <span className="text-neutral-500"><span aria-hidden className="mr-1 inline-block w-4 border-t border-dashed border-neutral-400 align-middle" />previous run</span>}
      </div>
      {ts.map((t, i) => (
        <TrackChart key={t.key} t={t} x={x} at={at} marks={marks} labels={i === 0} windowS={series.windowS} />
      ))}
      <input
        id={id}
        type="range"
        min={0}
        max={n - 1}
        step={1}
        value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-valuetext={`${clockLabel(w.atS, start)}: ${ts.map((t) => `${t.label} ${fmt(t.values[at], t.unit)}`).join(", ")}`}
        className="w-full accent-[#004add]"
      />
      <div className="flex justify-between font-mono text-xs text-neutral-500">
        <span>{clockLabel(0, start)}</span>
        <span>{clockLabel(n * series.windowS, start)}</span>
      </div>
    </section>
  );
}

function TrackChart({ t, x, at, marks, labels, windowS }: { t: Track; x: (i: number) => number; at: number; marks: Mark[]; labels: boolean; windowS: number }) {
  const top = Math.max(1e-9, ...t.values, ...(t.ghost ?? []), (t.target ?? 0) * 1.15);
  const y = (v: number) => 38 - (Math.min(v, top) / top) * 34;
  const path = (vs: number[]) => vs.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join("");
  const v = t.values[at];
  const over = t.target !== undefined && v > t.target;
  const step = x(1) - x(0);
  return (
    <figure className="min-w-0" data-testid={`track-${t.key}`}>
      <figcaption className="flex items-baseline justify-between text-xs">
        <span className="text-neutral-600">{t.label}</span>
        <span className={`font-mono tabular-nums ${over ? "text-[#b42318]" : "text-[#004add]"}`} data-testid={`readout-${t.key}`}>
          {fmt(v, t.unit)}
          {over && t.targetLabel ? ` (over ${t.targetLabel.replace(/^target /, "")})` : ""}
        </span>
      </figcaption>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-1 h-16 w-full border border-neutral-300 bg-white" role="img" aria-label={`${t.label} over time${t.targetLabel ? `, ${t.targetLabel}` : ""}`}>
        {overRuns(t.values, t.target).map(([a, b]) => (
          <rect key={a} data-testid="over-target" x={x(a) - step / 2} width={x(b) - x(a) + step} y="0" height="40" fill="#fde8e6" />
        ))}
        {marks.map((m) => {
          const mx = x(Math.floor(m.atS / windowS));
          return <line key={m.atS} x1={mx} x2={mx} y1="0" y2="40" stroke="#9aa5b1" strokeWidth="1" vectorEffect="non-scaling-stroke" />;
        })}
        {t.target !== undefined && <line data-testid="target-line" x1="0" x2="100" y1={y(t.target)} y2={y(t.target)} stroke="#b42318" strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />}
        {t.ghost && <path data-testid="ghost" d={path(t.ghost)} fill="none" stroke="#9aa5b1" strokeWidth="1.2" strokeDasharray="3 2" vectorEffect="non-scaling-stroke" />}
        <path d={path(t.values)} fill="none" stroke="#004add" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <line x1={x(at)} x2={x(at)} y1="0" y2="40" stroke="#1f2933" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      </svg>
      {labels && marks.length > 0 && (
        <div className="relative h-4 text-[10px] text-neutral-500" aria-hidden>
          {marks.map((m) => (
            <span key={m.atS} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${x(Math.floor(m.atS / windowS))}%` }}>
              {m.label}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

// Open on the worst moment, so the spike is in view before anyone drags.
const peakIndex = (vs: number[]) => vs.reduce((best, v, i) => (v > vs[best] ? i : best), 0);
