"use client";
// Your board and a reference (GH-76), over the whole page, side by side or in tabs (GH-120): what differs, then both designs under the same load. The
// scenario reveal and the practice problems share it.
import { useMemo, useState, type ReactNode } from "react";
import type { PublicReference } from "@/src/content/public";
import { gbpMonth, inPounds } from "@/src/contracts/money";
import type { CompareResult, DesignGraph, SimResult } from "@/src/contracts";
import { extraLines, missingLines, settingLines, structuralDiff } from "./compare";
import { columns, CELL } from "@/src/whiteboard/layout";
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

// A request that fails is quick, so the p99 of a board that did not serve its requests says nothing.
// It did not if it failed its error check, or if every request of one operation failed (GH-51).
const deadOp = (r: SimResult) => Object.keys(r.ops).find((op) => r.ops[op].errorRate >= 1);
const errorCheck = (r: SimResult) => r.invariants.find((i) => !i.pass && /^error rate/.test(i.label));
const served = (r: SimResult) => !errorCheck(r) && !deadOp(r);
const worstErrors = (r: SimResult) => `${Object.entries(r.ops).sort((a, b) => b[1].errorRate - a[1].errorRate)[0]?.[0] ?? ""}.p99Ms`;
// What the board failed, errors first, or null when it met every check.
function failure(r: SimResult): string | null {
  const errors = errorCheck(r);
  if (errors) return `${ratePct(errors.actual)} errors`;
  const dead = deadOp(r);
  if (dead) return `100% errors on ${opOf(dead)}`;
  return r.invariants.filter((i) => !i.pass).map((i) => inPounds(i.label).replaceAll("_", " ")).join("; ") || null;
}

type Show = "reference" | "mine" | "both";
const TABS: [Show, string][] = [["reference", "Reference"], ["mine", "Your board"], ["both", "Side by side"]];
const READABLE = 0.62; // board text is 16px, so about 10px
const caption = "pointer-events-none absolute left-3 top-2 z-10 text-[13px] font-medium text-muted";
const cell = "py-0.5 pe-4";

export function SplitView({ mineElements, mineGraph, mineResult, reference, refResult, compare = null, testCaseLabel, why, status, showCost = true, onClose }: {
  mineElements: unknown[]; mineGraph: DesignGraph; mineResult: SimResult | null; reference: Ref; refResult: SimResult | null; compare?: CompareResult | null;
  testCaseLabel?: string;
  why?: ReactNode; // replaces reference.whyMd
  status?: string | null; // said where the numbers will be, while there are none
  showCost?: boolean;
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

  const ops = refResult ? Object.keys(refResult.ops).sort().join("|") : "";
  // Its own memo: the numbers arrive after the board is up, and must not draw it again.
  const review = useMemo(() => Object.fromEntries((reference.reviewOnly ?? []).flatMap((r) => ref.nodes.filter((n) => n.type === r.type && n.label === r.label).map((n) => [n.id, r.why]))), [ref, reference.reviewOnly]);
  const explain = useMemo(() => ({ ops: ops ? ops.split("|") : [], review }), [ops, review]);
  const hasReview = Object.keys(review).length > 0;
  // Both at once only where half the page still shows the reference at a readable size.
  const [show, setShow] = useState<Show>(() => {
    const cols = Math.max(0, ...columns(ref).values()) + 1;
    const half = window.innerWidth / 2 - 64;
    return window.innerWidth >= 1024 && half / (cols * (CELL.w + CELL.gapX) - CELL.gapX) >= READABLE ? "both" : "reference";
  });

  const both = [mineResult, refResult].filter((r) => r !== null);
  const judged = both.find(served) ?? both[0];
  const key = judged ? worstKey(judged) : "";
  const unserved = both.find((r) => !served(r));
  const errorKey = unserved ? worstErrors(unserved) : key;
  const failures = ([["Yours", mineResult], ["The reference", refResult]] as const).flatMap(([who, r]) => {
    const what = r && failure(r);
    return what ? [`${who} failed: ${what}.`] : [];
  });
  const share = compare && mineResult && !failures.length ? beatShare(compare, reference.id, "mine", key) : null;
  const sameLoad = mineResult && refResult && mineResult.testCaseId === refResult.testCaseId && mineResult.seed === refResult.seed;
  const errors = [mineResult, refResult].some((r) => r && errorsAt(r, errorKey) > 0);
  const rows: [string, (r: SimResult) => string][] = [
    [`p99 (${opOf(key)})`, (r) => (served(r) ? ms(p99At(r, key)) : "n/a")],
    ...(errors ? [[`Errors (${opOf(errorKey)})`, (r: SimResult) => ratePct(errorsAt(r, errorKey))] as [string, (r: SimResult) => string]] : []),
    ...(showCost ? [["Estimated cloud bill a month", (r: SimResult) => gbpMonth(costOf(r))] as [string, (r: SimResult) => string]] : []),
  ];

  const tabs = TABS.map(([id, text]) => (
    <button key={id} type="button" role="tab" aria-selected={show === id} onClick={() => setShow(id)} className={`min-h-10 rounded-md px-3 text-sm font-medium ${id === "both" ? "max-lg:hidden" : "max-sm:flex-1"} ${show === id ? "bg-paper text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{text}</button>
  ));

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-paper sm:overflow-hidden"
      role="dialog"
      aria-label={`${reference.title} next to your design`}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="sticky top-0 z-20 flex shrink-0 items-center justify-between gap-3 border-b border-grid-major bg-paper px-4 py-2">
        <h2 className="t-h3">{reference.title}</h2>
        <div role="tablist" aria-label="Which design" className="ms-auto hidden gap-0.5 rounded-lg border border-grid-major bg-[#f3f5f9] p-0.5 sm:inline-flex">{tabs}</div>
        <button type="button" autoFocus onClick={onClose} className="min-h-11 shrink-0 rounded-lg border border-grid-major px-4 text-sm font-medium">Close</button>
      </div>
      <div role="tablist" aria-label="Which design" className="flex shrink-0 gap-0.5 border-b border-grid-major bg-[#f3f5f9] p-1 sm:hidden">{tabs}</div>
      <div className="t-ui grid shrink-0 gap-x-8 gap-y-3 order-2 p-4 sm:max-h-[34%] sm:grid-cols-2 sm:overflow-y-auto sm:border-t sm:border-grid-major">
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
          {/* The bill can read above a budget the design met (see judgedRun). */}
          {both.some((r) => r.samples) && <p className="t-caption mt-2">These are the middle of many runs that vary prices and speeds, so they can read above a limit the design met. Checks are judged on one run at typical values, the same run your grade uses.</p>}
          {sameLoad && testCaseLabel && <p className="t-caption mt-2">Same load for both: {testCaseLabel}</p>}
          {failures.map((f) => <p key={f} className="mt-2 font-medium text-bad">{f}</p>)}
          {share !== null && <p className="mt-2">The reference beats yours on p99 in <strong className="font-mono">{pct(share)}</strong> of runs.</p>}
        </section>
      </div>
      {/* On a phone a finger on the board pans it; the text under it scrolls the page. */}
      <div className={`grid shrink-0 order-1 h-[52dvh] border-b border-grid-major sm:h-auto sm:min-h-0 sm:flex-1 sm:shrink sm:border-b-0 ${show === "both" ? "grid-cols-2 divide-x divide-grid-major" : ""}`}>
        <div className={`relative min-h-0 min-w-0 ${show === "reference" ? "hidden" : ""}`}>
          <p className={caption}>Your board{extraIds.length > 0 && " · blue outline: not in the reference"}</p>
          <ReadOnlyLoader source={mine} marks={extraIds} minZoom={show === "both" ? 0.3 : 0.75} />
        </div>
        <div className={`relative min-h-0 min-w-0 ${show === "mine" ? "hidden" : ""}`}>
          <p className={caption}>Reference{missingIds.length > 0 && " · blue outline: not in yours"}{hasReview && " · dashed: checked by the review"}<span className="xl:hidden"> · drag to see the rest</span></p>
          <ReadOnlyLoader key={reference.id} source={theirs} marks={missingIds} minZoom={show === "both" ? 0.3 : 0.75} explain={explain} />
        </div>
      </div>
    </div>
  );
}
