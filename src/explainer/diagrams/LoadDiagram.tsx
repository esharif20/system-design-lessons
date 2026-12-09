"use client";

import { useState } from "react";
import { LOAD_RANGE, loadNumbers } from "../model";
import { Readout, Slider, UtilBar, fmtInt, fmtMs } from "../controls";

export function LoadDiagram({ operations }: { operations: { name: string; perSecond: number }[] }) {
  const reads = operations[0]?.perSecond ?? 5820;
  const posts = operations[1]?.perSecond ?? 180;
  const [rps, setRps] = useState(reads + posts);
  const [readShare, setReadShare] = useState(Math.round((reads / (reads + posts)) * 100) / 100);
  const n = loadNumbers(rps, readShare);
  return (
    <div className="space-y-4">
      <div className="flex h-10 border border-ink text-xs">
        <div className="flex items-center justify-center bg-accent text-paper transition-[width] duration-150" style={{ width: `${readShare * 100}%` }}>timeline reads</div>
        <div className="flex-1 bg-grid-major" title="posts" />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Readout label="Reads per second" value={fmtInt(n.readsPerSecond)} />
        <Readout label="Posts per second" value={fmtInt(n.postsPerSecond)} />
        <Readout label="p99 response" value={fmtMs(n.p99Ms)} tone={n.saturated ? "bad" : undefined} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <UtilBar label="App servers" u={n.util.app ?? 0} />
        <UtilBar label="Database" u={n.util.db ?? 0} />
      </div>
      <Slider label="Requests per second" value={rps} {...LOAD_RANGE.rps} onChange={setRps} format={(v) => `${fmtInt(v)} /s`} />
      <Slider label="Share of reads" value={readShare} {...LOAD_RANGE.readShare} onChange={setReadShare} format={(v) => `${Math.round(v * 100)}%`} />
    </div>
  );
}
