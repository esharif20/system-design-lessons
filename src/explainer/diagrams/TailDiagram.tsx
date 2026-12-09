"use client";

import { useState } from "react";
import { chanceAtLeastOneSlow } from "../model";
import { Slider, fmtPct } from "../controls";

export function TailDiagram({ slowShare, calls }: { slowShare: number; calls: number[] }) {
  const [n, setN] = useState(calls[Math.min(3, calls.length - 1)]);
  const chance = chanceAtLeastOneSlow(slowShare, n);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-10 gap-1" aria-hidden="true">
        {Array.from({ length: Math.min(n, 100) }, (_, i) => (
          <div key={i} className={`aspect-square border ${i === 0 && chance > 0.5 ? "border-bad bg-bad" : "border-grid-major bg-paper"}`} />
        ))}
      </div>
      <p className="text-sm text-muted">One call in <span className="num">{Math.round(1 / slowShare)}</span> is slow. A request making <span className="num">{n}</span> calls waits for the slowest.</p>
      <div className="num text-4xl text-accent" aria-live="polite">{fmtPct(chance)}</div>
      <p className="text-sm">chance that a request meets at least one slow call</p>
      <Slider label="Backend calls" value={n} min={1} max={calls[calls.length - 1]} step={1} onChange={setN} format={(v) => String(v)} />
    </div>
  );
}
