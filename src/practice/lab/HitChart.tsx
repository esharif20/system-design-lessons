"use client";
// Hit rate against reads replayed, on d3 linear scales with labelled axes and ticks. The plot is drawn
// at the element's real width (measured), so text never stretches. Dashed lines mark the target, the
// model's assumption and the learner's guess, each labelled at its right end.
import { scaleLinear } from "d3";
import { useEffect, useRef, useState } from "react";
import { pct } from "@/src/labs/words";

const H = 220;
const M = { l: 44, r: 12, t: 14, b: 40 };
const nf = new Intl.NumberFormat("en-GB", { notation: "compact" });

export type HitMark = { kind: "target" | "model" | "guess"; rate: number; label: string };

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

// Labels that would sit on top of each other are pushed apart, keeping their order.
function spread(ys: number[], gap: number): number[] {
  const order = ys.map((y, i) => [y, i] as const).sort((a, b) => a[0] - b[0]);
  const out = [...ys];
  let last = -Infinity;
  for (const [y, i] of order) {
    out[i] = Math.max(y, last + gap);
    last = out[i];
  }
  return out;
}

const STROKE = { target: "stroke-ink", model: "stroke-gold", guess: "stroke-muted" } as const;
const FILL = { target: "fill-ink", model: "fill-gold", guess: "fill-muted" } as const;

export function HitChart({ rates, total, points, requests, marks, measured }: { rates: number[]; total: number; points: number; requests: number; marks: HitMark[]; measured?: number }) {
  const [ref, W] = useWidth<HTMLDivElement>(560);
  const x = scaleLinear().domain([0, requests]).range([M.l, W - M.r]);
  const y = scaleLinear().domain([0, 1]).range([H - M.b, M.t]);
  const at = (i: number) => x(((i + 1) / points) * requests);
  const d = rates.slice(0, total).map((r, i) => `${i ? "L" : "M"}${at(i).toFixed(1)},${y(r).toFixed(1)}`).join("");
  const labelY = spread(marks.map((m) => y(m.rate) - 4), 13);
  return (
    <figure className="m-0">
      <div ref={ref} className="w-full">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={measured !== undefined ? `Hit rate settles at ${pct(measured)} over ${nf.format(requests)} reads` : "Hit rate, waiting for a run"}>
          <rect x={M.l} y={M.t} width={x(requests / 2) - M.l} height={H - M.t - M.b} className="fill-grid-fine/60" />
          <text x={M.l + 6} y={M.t + 13} className="fill-muted text-[11px]">warm-up, not scored</text>
          {y.ticks(5).map((t) => (
            <g key={`y${t}`}>
              <line x1={M.l} x2={W - M.r} y1={y(t)} y2={y(t)} className="stroke-grid-major" strokeWidth={1} />
              <text x={M.l - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted text-[11px] tabular-nums">{pct(t)}</text>
            </g>
          ))}
          {x.ticks(4).map((t, i, all) => (
            <g key={`x${t}`}>
              <line x1={x(t)} x2={x(t)} y1={H - M.b} y2={H - M.b + 4} className="stroke-grid-major" />
              <text x={x(t)} y={H - M.b + 16} textAnchor={i === all.length - 1 && t === requests ? "end" : "middle"} className="fill-muted text-[11px] tabular-nums">{nf.format(t)}</text>
            </g>
          ))}
          <text x={(M.l + W - M.r) / 2} y={H - 4} textAnchor="middle" className="fill-ink text-[11px]">Reads replayed</text>
          <text transform={`translate(11 ${(M.t + H - M.b) / 2}) rotate(-90)`} textAnchor="middle" className="fill-ink text-[11px]">Hit rate</text>
          {marks.map((m, i) => (
            <g key={m.kind}>
              <line data-target-line={m.kind === "target" ? "" : undefined} x1={M.l} x2={W - M.r} y1={y(m.rate)} y2={y(m.rate)} className={STROKE[m.kind]} strokeWidth={m.kind === "guess" ? 1.5 : 2} strokeDasharray={m.kind === "guess" ? "2 4" : "6 5"} />
              <text x={W - M.r - 4} y={labelY[i]} textAnchor="end" className={`${FILL[m.kind]} text-[11px] font-medium`} paintOrder="stroke" stroke="white" strokeWidth={3}>{m.label}</text>
            </g>
          ))}
          <path d={d} fill="none" className="stroke-accent" strokeWidth={2.5} strokeLinejoin="round" />
        </svg>
      </div>
    </figure>
  );
}
