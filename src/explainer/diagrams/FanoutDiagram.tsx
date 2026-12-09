"use client";

import { useState } from "react";
import { CELEBRITY_POSTS_PER_SECOND, fanoutNumbers, type FanoutDesign } from "../model";
import { Readout, Slider, UtilBar, fmtInt } from "../controls";

type Fanout = { averageFollowers: number; postsPerSecond: number; largestAudience: number };

const DESIGNS: { id: FanoutDesign; name: string; how: string }[] = [
  { id: "write", name: "Fan out on write", how: "Each post is copied into every follower's timeline cache." },
  { id: "read", name: "Read on demand", how: "Each timeline read merges the posts of everyone you follow." },
  { id: "hybrid", name: "Hybrid", how: "Ordinary accounts fan out; the very large ones are merged at read time." },
];

export function FanoutDiagram({ fanout, readsPerSecond, withCelebrity }: { fanout: Fanout; readsPerSecond: number; withCelebrity: boolean }) {
  const [audience, setAudience] = useState(withCelebrity ? Math.round(fanout.largestAudience / 2) : 1);
  const input = { readsPerSecond, postsPerSecond: fanout.postsPerSecond, averageFollowers: fanout.averageFollowers, celebrityAudience: audience };
  const shown = withCelebrity ? DESIGNS : DESIGNS.slice(0, 2);
  const nums = shown.map((d) => ({ ...d, n: fanoutNumbers(d.id, input) }));
  const max = Math.max(...nums.map((x) => x.n.opsPerSecond));
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        <span className="num">{fmtInt(readsPerSecond)}</span> reads/s, <span className="num">{fanout.postsPerSecond}</span> posts/s, <span className="num">{fanout.averageFollowers}</span> followers on average.
      </p>
      <ul className="space-y-4">
        {nums.map(({ id, name, how, n }) => (
          <li key={id}>
            <div className="flex items-baseline justify-between"><span className="font-medium">{name}</span><span className={`num ${n.overloaded ? "text-bad" : ""}`}>{fmtInt(n.opsPerSecond)} ops/s</span></div>
            <p className="text-xs text-muted">{how}</p>
            <div className="mt-1 h-3 bg-grid-major"><div className={`h-3 transition-[width] duration-200 ${n.overloaded ? "bg-bad" : "bg-accent"}`} style={{ width: `${(n.opsPerSecond / max) * 100}%` }} /></div>
            <div className="mt-2"><UtilBar label="Busiest store" u={n.util} /></div>
          </li>
        ))}
      </ul>
      {withCelebrity && (
        <>
          <Slider label="Celebrity audience" value={audience} min={1} max={fanout.largestAudience} step={500} onChange={setAudience} format={(v) => `${fmtInt(v)}`} />
          <Readout label="Celebrity posts per second" value={String(CELEBRITY_POSTS_PER_SECOND)} />
        </>
      )}
    </div>
  );
}
