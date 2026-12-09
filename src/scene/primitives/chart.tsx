"use client";

// A flat chart for the response-time steps: one bar per request (optionally sliding into sorted
// order) or a histogram of a simulator run, with percentile markers and dashed targets. Sized to its
// box in CSS pixels, so text never scales with the stage.
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Chart } from "../types";
import { INK, OP_COLOUR } from "../tones";

const PAD = { top: 34, right: 18, bottom: 44, left: 52 };
const ROW = 15; // histogram marker labels: one row each, so close percentiles never overprint

// Round tick steps: 1, 2 or 5 times a power of ten, the one giving closest to five ticks.
export function ticks(max: number, count = 5): number[] {
  if (!(max > 0)) return [0];
  const raw = max / count, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).reduce((a, b) => (Math.abs(max / b - count) < Math.abs(max / a - count) ? b : a));
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

// Bars: the x slot of each request; sorted charts place each bar at its rank.
export function slots(values: number[], sorted: boolean): number[] {
  if (!sorted) return values.map((_, k) => k);
  const order = values.map((v, k) => ({ v, k })).sort((a, b) => a.v - b.v || a.k - b.k);
  const rank = new Array<number>(values.length);
  order.forEach(({ k }, r) => (rank[k] = r));
  return rank;
}

const ms = (v: number) => `${Math.round(v).toLocaleString("en-GB")} ms`;

export function ChartView({ chart, reduced, label }: { chart: Chart; reduced: boolean; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const top0 = chart.kind === "histogram" ? PAD.top + ROW * Math.max(0, chart.markers.length + chart.limits.length - 1) : PAD.top;
  const iw = Math.max(0, w - PAD.left - PAD.right), ih = Math.max(0, h - top0 - PAD.bottom);
  const t = { duration: reduced ? 0 : 0.8, ease: [0.77, 0, 0.175, 1] as [number, number, number, number] };
  const lines = [...chart.markers.map((m) => ({ ...m, dashed: false })), ...chart.limits.map((m) => ({ ...m, dashed: true }))];

  let body: React.ReactNode = null;
  if (iw > 0 && ih > 0 && chart.kind === "bars") {
    const top = Math.max(...chart.values, ...lines.map((l) => l.value)) * 1.05;
    const y = (v: number) => PAD.top + ih - (v / top) * ih;
    const bw = iw / chart.values.length, xs = slots(chart.values, chart.sorted);
    body = (
      <>
        {ticks(top).map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} stroke="var(--grid-major)" />
            <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="scn-chart-tick">{v.toLocaleString("en-GB")}</text>
          </g>
        ))}
        {chart.values.map((v, k) => (
          <motion.rect key={k} initial={false} animate={{ x: PAD.left + xs[k] * bw + bw * 0.12 }} transition={t}
            y={y(v)} width={Math.max(1, bw * 0.76)} height={Math.max(1, PAD.top + ih - y(v))} rx={Math.min(2, bw * 0.2)}
            fill={v > (chart.markers.find((m) => /p9/.test(m.label))?.value ?? Infinity) ? OP_COLOUR.fail : OP_COLOUR.read} opacity={0.85} />
        ))}
        {lines.map((l, k) => (
          <motion.g key={l.label} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 0.6 + k * 0.15 }}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={y(l.value)} y2={y(l.value)} stroke={l.dashed ? "var(--gold)" : INK} strokeWidth={1.5} strokeDasharray={l.dashed ? "6 4" : undefined} />
            <text x={PAD.left + 6} y={y(l.value) - 6} className="scn-chart-mark" data-dashed={l.dashed || undefined}>{l.label} · {ms(l.value)}</text>
          </motion.g>
        ))}
        <text x={14} y={PAD.top + ih / 2} transform={`rotate(-90 14 ${PAD.top + ih / 2})`} textAnchor="middle" className="scn-chart-axis">{chart.axis}</text>
        <text x={PAD.left + iw / 2} y={h - 12} textAnchor="middle" className="scn-chart-axis">{chart.sorted ? "requests, fastest to slowest" : "requests, in arrival order"}</text>
      </>
    );
  } else if (iw > 0 && ih > 0) {
    // The axis ends a little past the furthest marker; the few slower requests are counted in a note,
    // so one open-ended overflow bin cannot squash the rest of the chart.
    const edges = chart.edges, right = Math.min(edges.at(-1) ?? 1, Math.max(...lines.map((l) => l.value * 1.35), edges[Math.min(edges.length - 1, 4)] ?? 1));
    const beyond = chart.values.reduce((n, c, k) => n + (edges[k] >= right ? c : 0), 0);
    const x = (v: number) => PAD.left + (v / right) * iw;
    const peak = Math.max(...chart.values, 1);
    const y = (c: number) => top0 + ih - (c / peak) * ih;
    // Marker labels alternate rows so p95 and p99 never print on top of each other.
    body = (
      <>
        <line x1={PAD.left} x2={PAD.left + iw} y1={top0 + ih} y2={top0 + ih} stroke={INK} />
        {ticks(right).map((v) => (
          <text key={v} x={x(v)} y={top0 + ih + 18} textAnchor="middle" className="scn-chart-tick">{v.toLocaleString("en-GB")}</text>
        ))}
        {chart.values.map((c, k) => edges[k] < right && (
          <motion.rect key={k} x={x(edges[k]) + 0.5} width={Math.max(1, x(Math.min(right, edges[k + 1])) - x(edges[k]) - 1)}
            initial={reduced ? false : { y: top0 + ih, height: 0 }} animate={{ y: y(c), height: top0 + ih - y(c) }}
            transition={{ ...t, delay: reduced ? 0 : k * 0.012 }} fill={OP_COLOUR.read} opacity={0.85} />
        ))}
        {lines.map((l, k) => (
          <motion.g key={l.label} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 0.7 + k * 0.15 }}>
            <line x1={x(l.value)} x2={x(l.value)} y1={top0 - 22 - (lines.length - 1 - k) * ROW} y2={top0 + ih} stroke={l.dashed ? "var(--gold)" : INK} strokeWidth={1.5} strokeDasharray={l.dashed ? "6 4" : undefined} />
            <text x={x(l.value)} y={top0 - 10 - (lines.length - 1 - k) * ROW} textAnchor={x(l.value) > PAD.left + iw * 0.8 ? "end" : "start"} dx={x(l.value) > PAD.left + iw * 0.8 ? -4 : 4} className="scn-chart-mark" data-dashed={l.dashed || undefined}>{l.label} {ms(l.value)}</text>
          </motion.g>
        ))}
        {beyond > 0 && <text x={PAD.left + iw} y={top0 + ih - 26} textAnchor="end" className="scn-chart-mark">{beyond} slower →</text>}
        <text x={PAD.left + iw / 2} y={h - 8} textAnchor="middle" className="scn-chart-axis">{chart.axis}</text>
      </>
    );
  }

  return (
    <div ref={box} className="scn-chart">
      <svg width={w} height={h} role="img" aria-label={`${label}. ${lines.map((l) => `${l.label} ${ms(l.value)}`).join(", ")}`}>{body}</svg>
    </div>
  );
}
