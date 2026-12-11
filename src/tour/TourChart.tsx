// p99 against the load multiplier, on a log scale because the tail goes from milliseconds to minutes.
// The predicted point is dashed, the actual one solid. Plain SVG: no chart library.
import type { Point } from "./tourModel";

const W = 320;
const H = 156;
const PAD = { l: 34, r: 12, t: 22, b: 40 };

export function TourChart({ points, predicted, actual }: { points: readonly Point[]; predicted: number; actual: number | null }) {
  const xs = points.map((p) => p.x);
  const logs = points.map((p) => Math.log10(Math.max(1, p.p99Ms)));
  const lo = Math.min(...logs);
  const hi = Math.max(...logs, lo + 1);
  const x = (v: number) => PAD.l + ((v - Math.min(...xs)) / (Math.max(...xs) - Math.min(...xs) || 1)) * (W - PAD.l - PAD.r);
  const y = (ms: number) => H - PAD.b - ((Math.log10(Math.max(1, ms)) - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const d = points.map((p, n) => `${n ? "L" : "M"}${x(p.x).toFixed(1)} ${y(p.p99Ms).toFixed(1)}`).join(" ");
  return (
    <figure className="tour-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`p99 against load from ×${Math.min(...xs)} to ×${Math.max(...xs)}. You called ×${predicted}${actual === null ? "" : `; it broke at ×${actual}`}.`}>
        <path d={d} fill="none" stroke="var(--ink)" strokeWidth="1.5" />
        {points.map((p) => <circle key={p.x} cx={x(p.x)} cy={y(p.p99Ms)} r="2.5" fill={p.pass ? "var(--good)" : "var(--bad)"} />)}
        <line x1={x(predicted)} x2={x(predicted)} y1={PAD.t} y2={H - PAD.b} stroke="var(--accent)" strokeDasharray="4 3" />
        {actual !== null && <line x1={x(actual)} x2={x(actual)} y1={PAD.t} y2={H - PAD.b} stroke="var(--bad)" />}
        {/* Axes: load across, p99 up (log). */}
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} stroke="var(--grid-major)" />
        <line x1={PAD.l} x2={PAD.l} y1={PAD.t} y2={H - PAD.b} stroke="var(--grid-major)" />
        {[Math.min(...xs), Math.max(...xs)].map((v) => <text key={v} x={x(v)} y={H - PAD.b + 12} textAnchor={v === Math.min(...xs) ? "start" : "end"} className="tour-chart-t" fill="var(--muted)">×{v}</text>)}
        <text x={(PAD.l + W - PAD.r) / 2} y={H - 2} textAnchor="middle" className="tour-chart-t" fill="var(--muted)">load, times today&apos;s</text>
        <text x={4} y={PAD.t + 4} className="tour-chart-t" fill="var(--muted)">p99</text>
        <text x={4} y={H - PAD.b} className="tour-chart-t" fill="var(--muted)">log</text>
        {/* Labels sit on opposite sides of their lines, so two close calls never print over each other. */}
        <text x={x(predicted) + (actual !== null && actual < predicted ? 5 : -5)} y={H - PAD.b - 5} textAnchor={actual !== null && actual < predicted ? "start" : "end"} className="tour-chart-t" fill="var(--accent)">you ×{predicted}</text>
        {actual !== null && actual !== predicted && <text x={x(actual) + (x(actual) - PAD.l < 56 ? 5 : actual < predicted ? -5 : 5)} y={12} textAnchor={x(actual) - PAD.l < 56 ? "start" : actual < predicted ? "end" : "start"} className="tour-chart-t" fill="var(--bad)">actual ×{actual}</text>}
      </svg>
    </figure>
  );
}
