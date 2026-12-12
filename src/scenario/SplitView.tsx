"use client";
// Your board beside a reference (GH-76): what differs, then both designs under the same load. The
// scenario reveal and the practice problems share it.
import { useMemo, type ReactNode } from "react";
import type { PublicReference } from "@/src/content/public";
import { formatGbp } from "@/src/contracts/money";
import type { CompareResult, DesignGraph, SimResult } from "@/src/contracts";
import { extraLines, missingLines, settingLines, structuralDiff } from "./compare";
import { median, ms, opOf, pct, ratePct, worstP99 } from "./runs";
import { ReadOnlyLoader } from "./ReadOnlyLoader";

// No PDF pages in the browser (src/content/public.ts).
type Ref = Pick<PublicReference, "id" | "title" | "graph" | "model" | "reviewOnly"> & { whyMd?: string };

// "<reference> beats yours on p99 in N% of runs": from compareDesigns, where wins are a-better shares.
export function beatShare(cmp: CompareResult, refId: string, mineId: string, key: string): number | null {
  const w = cmp.wins.find((x) => x.metric === key && ((x.a === refId && x.b === mineId) || (x.a === mineId && x.b === refId)));
  if (!w) return null;
  return w.a === refId ? w.aBetterShare : 1 - w.aBetterShare;
}

// The reveal brings Monte Carlo runs (samples), practice one seeded run (ops).
const worstKey = (r: SimResult) =>
  worstP99(r.samples)?.key ?? (Object.entries(r.ops).sort((a, b) => b[1].p99Ms - a[1].p99Ms)[0]?.[0] ?? "") + ".p99Ms";
const p99At = (r: SimResult, key: string) => (r.samples?.[key] ? median(r.samples[key]) : (r.ops[key.replace(/\.p99Ms$/, "")]?.p99Ms ?? NaN));
const costOf = (r: SimResult) => median(r.samples?.monthlyCostUsd ?? [r.monthlyCostUsd]);
const errorsAt = (r: SimResult, key: string) => r.ops[key.replace(/\.p99Ms$/, "")]?.errorRate ?? 0;

const caption = "pointer-events-none absolute left-3 top-2 z-10 text-[13px] font-medium text-muted";
const cell = "py-0.5 pe-4";

export function SplitView({ mineElements, mineGraph, mineResult, reference, refResult, compare = null, testCaseLabel, why, status, showCost = true, full = false, onClose }: {
  mineElements: unknown[]; mineGraph: DesignGraph; mineResult: SimResult | null; reference: Ref; refResult: SimResult | null; compare?: CompareResult | null;
  testCaseLabel?: string;
  why?: ReactNode; // replaces reference.whyMd
  status?: string | null; // said where the numbers will be, while there are none
  showCost?: boolean;
  full?: boolean; // over the whole page, rather than over the board it was opened from
  onClose: () => void;
}) {
  const ref = reference.graph as DesignGraph;
  const d = useMemo(() => structuralDiff(mineGraph, ref), [mineGraph, ref]);
  const lines = [...missingLines(mineGraph, ref), ...settingLines(mineGraph, ref), ...extraLines(mineGraph, ref)];
  // Kept stable: the boards read them once, when they mount.
  const mine = useMemo(() => ({ kind: "elements" as const, elements: mineElements }), [mineElements]);
  const theirs = useMemo(() => ({ kind: "graph" as const, graph: ref, model: reference.model }), [ref, reference.model]);
  const missingIds = useMemo(() => d.missing.nodes.map((n) => n.id), [d]);
  const extraIds = useMemo(() => d.extra.nodes.map((n) => n.id), [d]);

  const key = mineResult ? worstKey(mineResult) : refResult ? worstKey(refResult) : "";
  const share = compare && mineResult ? beatShare(compare, reference.id, "mine", key) : null;
  const sameLoad = mineResult && refResult && mineResult.testCaseId === refResult.testCaseId && mineResult.seed === refResult.seed;
  const errors = [mineResult, refResult].some((r) => r && errorsAt(r, key) > 0);
  const rows: [string, (r: SimResult) => string][] = [
    [`p99 (${opOf(key)})`, (r) => ms(p99At(r, key))],
    ...(errors ? [[`Errors (${opOf(key)})`, (r: SimResult) => ratePct(errorsAt(r, key))] as [string, (r: SimResult) => string]] : []),
    ...(showCost ? [["Estimated cloud bill a month", (r: SimResult) => formatGbp(costOf(r))] as [string, (r: SimResult) => string]] : []),
  ];

  return (
    // Below the wide layout the board's sheet sits over it, so the view takes the whole screen.
    <div
      className={`fixed inset-0 z-50 flex flex-col overflow-y-auto bg-paper sm:overflow-hidden ${full ? "" : "lg:absolute lg:z-20"}`}
      role="dialog"
      aria-label={`${reference.title} next to your design`}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-3 border-b border-grid-major bg-paper px-4 py-2">
        <h2 className="t-h3">{reference.title}</h2>
        <button type="button" autoFocus onClick={onClose} className="min-h-11 shrink-0 rounded-lg border border-grid-major px-4 text-sm font-medium">Close</button>
      </div>
      {/* First on a phone, under the boards from 640px. */}
      <div className="t-ui grid shrink-0 gap-x-8 gap-y-3 border-b border-grid-major p-4 sm:order-2 sm:max-h-[45%] sm:grid-cols-2 sm:overflow-y-auto sm:border-b-0 sm:border-t">
        <section aria-label="What differs" className="max-w-[34rem]">
          <ul className="grid gap-1.5">
            {lines.map((l) => <li key={l}>{l}</li>)}
          </ul>
          {lines.length === 0 && <p>Your design has the same parts and connections as the reference.</p>}
          {why ?? (reference.whyMd && <p className="mt-3">{reference.whyMd}</p>)}
          {!!reference.reviewOnly?.length && (
            <div className="mt-3">
              <h3 className="font-medium">Checked by the review, not the run</h3>
              <ul className="mt-1.5 grid gap-1.5">
                {reference.reviewOnly.map((r) => <li key={r.label}><span className="font-medium">{r.label}.</span> {r.why}</li>)}
              </ul>
            </div>
          )}
        </section>
        <section aria-label="Numbers">
          {mineResult || refResult ? (
            <table className="w-full max-w-md text-[13px]">
              <thead><tr className="text-left text-muted"><th className="font-normal"> </th><th className="font-normal">You</th><th className="font-normal">Reference</th></tr></thead>
              <tbody>
                {rows.map(([name, of]) => (
                  <tr key={name}><td className={cell}>{name}</td><td className={`num ${cell}`}>{mineResult ? of(mineResult) : "n/a"}</td><td className={`num ${cell}`}>{refResult ? of(refResult) : "n/a"}</td></tr>
                ))}
              </tbody>
            </table>
          ) : status && <p className="text-muted">{status}</p>}
          {sameLoad && testCaseLabel && <p className="t-caption mt-2">Same load for both: {testCaseLabel}</p>}
          {share !== null && <p className="mt-2">The reference beats yours on p99 in <strong className="font-mono">{pct(share)}</strong> of runs.</p>}
        </section>
      </div>
      {/* On a phone the boards stack and do not take touches, so a finger on one still scrolls. */}
      <div className="grid shrink-0 divide-y divide-grid-major max-sm:pointer-events-none sm:order-1 sm:min-h-0 sm:flex-1 sm:shrink sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="relative h-64 sm:h-auto">
          <p className={caption}>Your board{extraIds.length > 0 && " · dashed outline: not in the reference"}</p>
          <ReadOnlyLoader source={mine} marks={extraIds} />
        </div>
        <div className="relative h-64 sm:h-auto">
          <p className={caption}>Reference{missingIds.length > 0 && " · dashed outline: not in yours"}</p>
          <ReadOnlyLoader key={reference.id} source={theirs} marks={missingIds} />
        </div>
      </div>
    </div>
  );
}
