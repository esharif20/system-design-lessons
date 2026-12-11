"use client";
// The approach race, opened in Approaches after a pass: your design and each reference on one plot,
// p99 across (log scale) and monthly cost up, all from the same seeded run of the main test case.
import { useEffect, useState } from "react";
import type { Problem } from "@/src/contracts";
import { formatGbp } from "@/src/contracts/money";
import { ms } from "@/src/scenario/runs";
import { place, type RacePoint } from "./racePoints";
import type { RaceRequest, RaceResponse } from "./race.worker";

export type RunRace = (req: RaceRequest) => Promise<RacePoint[]>;

const workerRace: RunRace = (req) =>
  new Promise((ok, fail) => {
    const w = new Worker(new URL("./race.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<RaceResponse>) => { w.terminate(); return "error" in e.data ? fail(new Error(e.data.error)) : ok(e.data.points); };
    w.onerror = () => { w.terminate(); fail(new Error("The approaches could not be run.")); };
    w.postMessage(req);
  });

const W = 320, H = 196, L = 44, R = 12, T = 12, B = 34;

export function Race({ problem, values, mine, limitMs, costed, race = workerRace }: { problem: Problem; values?: Record<string, number>; mine?: RacePoint; limitMs?: number; costed: boolean; race?: RunRace }) {
  const [refs, setRefs] = useState<RacePoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    race({ problem, values }).then((p) => live && setRefs(p), (e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [problem, values, race]);

  if (error) return <p role="alert" className="t-caption text-bad">{error}</p>;
  if (!refs) return <p className="t-caption">Running each approach on the same load</p>;
  const points = [...refs, ...(mine ? [mine] : [])];
  const { placed, lo, hi, maxCost, limitX } = place(points, limitMs);
  const flat = !costed || maxCost === 0;
  const pw = W - L - R, ph = H - T - B;
  const px = (x: number) => L + x * pw;
  const py = (y: number) => T + (flat ? ph / 2 : ph - y * ph);
  const ticks = [1, 10, 100, 1000, 10_000, 100_000].filter((t) => Math.log10(t) >= lo && Math.log10(t) <= hi);

  return (
    <figure className="grid gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Approach race: ${points.map((p) => `${p.mine ? "your design" : p.label}, p99 ${ms(p.p99Ms)}${flat ? "" : `, ${formatGbp(p.costUsd)} a month`}`).join("; ")}`} className="w-full">
        <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} stroke="var(--grid-major)" />
        {!flat && <line x1={L} x2={L} y1={T} y2={T + ph} stroke="var(--grid-major)" />}
        {ticks.map((t) => {
          const x = px((Math.log10(t) - lo) / (hi - lo));
          return (
            <g key={t}>
              <line x1={x} x2={x} y1={T} y2={T + ph} stroke="var(--grid-fine)" />
              <text x={x} y={T + ph + 14} textAnchor="middle" className="fill-muted font-mono text-[10px]">{ms(t)}</text>
            </g>
          );
        })}
        {limitX !== undefined && (
          <g>
            <line x1={px(limitX)} x2={px(limitX)} y1={T} y2={T + ph} stroke="var(--bad)" strokeDasharray="3 3" />
            <text x={px(limitX) + 4} y={T + 9} className="fill-bad text-[10px]">limit</text>
          </g>
        )}
        {!flat && (
          <>
            <text x={L - 6} y={T + 4} textAnchor="end" className="fill-muted font-mono text-[10px]">{formatGbp(maxCost)}</text>
            <text x={L - 6} y={T + ph} textAnchor="end" className="fill-muted font-mono text-[10px]">0</text>
          </>
        )}
        <text x={L + pw / 2} y={H - 4} textAnchor="middle" className="fill-muted text-[11px]">p99, lower is better</text>
        {placed.map((p) => (
          <g key={p.id}>
            <circle cx={px(p.x)} cy={py(p.y)} r={p.mine ? 6 : 4.5} fill={p.mine ? "var(--accent)" : "var(--paper)"} stroke={p.mine ? "var(--ink)" : "var(--ink)"} strokeWidth={p.mine ? 1.5 : 1} />
          </g>
        ))}
      </svg>
      <ul className="grid gap-1" aria-label="Designs on the plot">
        {placed.map((p) => (
          <li key={p.id} className="t-caption flex items-baseline gap-2">
            <span aria-hidden className={`inline-block size-2.5 shrink-0 translate-y-px rounded-full border border-ink ${p.mine ? "bg-accent" : "bg-paper"}`} />
            <span className={`min-w-0 flex-1 ${p.mine ? "font-medium text-ink" : ""}`}>{p.mine ? "Your design" : p.label}</span>
            <span className="num text-ink">{ms(p.p99Ms)}</span>
            {!flat && <span className="num w-14 text-end text-ink">{formatGbp(p.costUsd)}</span>}
          </li>
        ))}
      </ul>
      <figcaption className="t-caption">{flat ? "Each design on one seeded run of the main load. These designs carry no price, so only p99 is compared." : "Each design on one seeded run of the main load: further left is faster, lower is cheaper. Cost is a monthly estimate from list prices."}</figcaption>
    </figure>
  );
}
