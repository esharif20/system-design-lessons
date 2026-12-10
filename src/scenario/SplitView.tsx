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
    <div className="absolute inset-0 z-20 flex flex-col bg-paper" role="dialog" aria-label={`${reference.title} next to your design`}>
      <div className="flex items-center justify-between gap-3 border-b border-grid-major px-4 py-2">
        <h2 className="t-h3">{reference.title}</h2>
        <button type="button" onClick={onClose} className="min-h-11 shrink-0 rounded-lg border border-grid-major px-4 text-sm font-medium">Close</button>
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-2 divide-y divide-grid-major sm:grid-cols-2 sm:grid-rows-1 sm:divide-x sm:divide-y-0">
        <div className="relative"><p className="absolute left-3 top-2 z-10 text-[13px] font-medium text-muted">Your board</p><ReadOnlyLoader source={{ kind: "elements", elements: mineElements }} /></div>
        <div className="relative"><p className="absolute left-3 top-2 z-10 text-[13px] font-medium text-muted">Reference</p><ReadOnlyLoader source={{ kind: "graph", graph: reference.graph as DesignGraph, model: reference.model }} /></div>
      </div>
      <div className="t-ui grid max-h-[40%] shrink-0 gap-x-8 gap-y-2 overflow-y-auto border-t border-grid-major p-4 sm:grid-cols-2">
        {(m || r) && <table className="num w-full max-w-md self-start text-[13px]">
          <thead><tr className="text-left text-muted"><th className="font-normal"> </th><th className="font-normal">You</th><th className="font-normal">Reference</th></tr></thead>
          <tbody>
            <tr><td>p99 {m?.key ? `(${opOf(m.key)})` : ""}</td><td>{m ? ms(m.p99) : "n/a"}</td><td>{r ? ms(r.p99) : "n/a"}</td></tr>
            <tr><td>Estimated cloud bill a month</td><td>{m ? formatGbp(m.cost) : "n/a"}</td><td>{r ? formatGbp(r.cost) : "n/a"}</td></tr>
          </tbody>
        </table>}
        <div className="max-w-[34rem]">
        {share !== null && <p>The reference beats yours on p99 in <strong className="font-mono">{pct(share)}</strong> of runs.</p>}
        <p className="mt-2 first:mt-0">{reference.whyMd}</p>
        </div>
      </div>
    </div>
  );
}
