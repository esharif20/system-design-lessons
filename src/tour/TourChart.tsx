// p99 against the load multiplier, on a log scale because the tail goes from milliseconds to minutes.
// The predicted point is dashed, the actual one solid. Plain SVG: no chart library.
import type { Point } from "./tourModel";

const W = 320;
const H = 132;
const PAD = { l: 14, r: 14, t: 22, b: 22 };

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
        {/* Labels sit on opposite sides of their lines, so two close calls never print over each other. */}
        <text x={x(predicted) + (actual !== null && actual < predicted ? 5 : -5)} y={H - 6} textAnchor={actual !== null && actual < predicted ? "start" : "end"} className="tour-chart-t" fill="var(--accent)">you ×{predicted}</text>
        {actual !== null && actual !== predicted && <text x={x(actual) + (actual < predicted ? -5 : 5)} y={12} textAnchor={actual < predicted ? "end" : "start"} className="tour-chart-t" fill="var(--bad)">actual ×{actual}</text>}
      </svg>
    </figure>
  );
}
