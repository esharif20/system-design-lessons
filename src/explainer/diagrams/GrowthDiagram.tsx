"use client";

import { useState } from "react";
import { growthNumbers, type GrowthChoice } from "../model";
import { Readout, UtilBar, fmtMs } from "../controls";

const CHOICES: { id: GrowthChoice; name: string }[] = [
  { id: "none", name: "As it is" },
  { id: "up", name: "Scale up: a machine twice as fast" },
  { id: "out", name: "Scale out: a second shard" },
];

export function GrowthDiagram() {
  const [c, setC] = useState<GrowthChoice>("none");
  const n = growthNumbers(c);
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="How to grow" className="flex flex-wrap gap-2">
        {CHOICES.map((x) => (
          <button key={x.id} role="radio" aria-checked={c === x.id} onClick={() => setC(x.id)} className={`border px-3 py-1.5 text-sm ${c === x.id ? "border-accent bg-accent text-paper" : "border-grid-major"}`}>{x.name}</button>
        ))}
      </div>
      <UtilBar label="Database at 9,000 requests per second" u={n.util} />
      <Readout label="p99 response" value={fmtMs(n.p99Ms)} tone={n.util >= 1 ? "bad" : "good"} />
    </div>
  );
}
