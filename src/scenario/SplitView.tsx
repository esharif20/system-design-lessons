"use client";
import type { PublicReference } from "@/src/content/public";
import { formatGbp } from "@/src/contracts/money";
import type { CompareResult, DesignGraph, SimResult } from "@/src/contracts";
import { median, ms, opOf, pct, worstP99 } from "./runs";
import { ReadOnlyLoader } from "./ReadOnlyLoader";

type Ref = PublicReference; // no PDF pages in the browser (src/content/public.ts)

// "<reference> beats yours on p99 in N% of runs": from compareDesigns, where wins are a-better shares.
export function beatShare(cmp: CompareResult, refId: string, mineId: string, key: string): number | null {
  const w = cmp.wins.find((x) => x.metric === key && ((x.a === refId && x.b === mineId) || (x.a === mineId && x.b === refId)));
  if (!w) return null;
  return w.a === refId ? w.aBetterShare : 1 - w.aBetterShare;
}

const row = (r: SimResult) => {
  const p = worstP99(r.samples);
  return { p99: p ? median(p.values) : NaN, cost: median(r.samples?.monthlyCostUsd ?? [r.monthlyCostUsd]), key: p?.key ?? "" };
};

export function SplitView({ mineElements, mineResult, reference, refResult, compare, onClose }: {
  mineElements: unknown[]; mineResult: SimResult | null; reference: Ref; refResult: SimResult | null; compare: CompareResult | null; onClose: () => void;
}) {
  const m = mineResult ? row(mineResult) : null;
  const r = refResult ? row(refResult) : null;
  const share = compare && m ? beatShare(compare, reference.id, "mine", m.key) : null;
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-white" role="dialog" aria-label={`${reference.title} next to your design`}>
      <div className="flex items-center justify-between border-b border-neutral-300 px-4 py-2">
        <h2 className="font-medium">{reference.title}</h2>
        <button type="button" onClick={onClose} className="border border-neutral-300 px-3 py-1 text-sm">Close</button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-neutral-300">
        <div className="relative"><p className="absolute left-3 top-2 z-10 text-[13px] font-medium text-muted">Your board</p><ReadOnlyLoader source={{ kind: "elements", elements: mineElements }} /></div>
        <div className="relative"><p className="absolute left-3 top-2 z-10 text-[13px] font-medium text-muted">Reference</p><ReadOnlyLoader source={{ kind: "graph", graph: reference.graph as DesignGraph }} /></div>
      </div>
      <div className="border-t border-neutral-300 p-4 text-sm">
        <table className="w-full max-w-md font-mono text-xs tabular-nums">
          <thead><tr className="text-left text-neutral-500"><th className="font-normal"> </th><th className="font-normal">You</th><th className="font-normal">Reference</th></tr></thead>
          <tbody>
            <tr><td>p99 {m?.key ? `(${opOf(m.key)})` : ""}</td><td>{m ? ms(m.p99) : "n/a"}</td><td>{r ? ms(r.p99) : "n/a"}</td></tr>
            <tr><td>Monthly cost</td><td>{m ? formatGbp(m.cost) : "n/a"}</td><td>{r ? formatGbp(r.cost) : "n/a"}</td></tr>
          </tbody>
        </table>
        {share !== null && <p className="mt-2">The reference beats yours on p99 in <strong className="font-mono">{pct(share)}</strong> of runs.</p>}
        <p className="mt-2 max-w-prose text-neutral-700">{reference.whyMd}</p>
      </div>
    </div>
  );
}
