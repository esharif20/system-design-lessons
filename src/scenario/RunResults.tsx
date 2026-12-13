import { gbpMonth, inPounds } from "@/src/contracts/money";
import type { Invariant, InvariantResult, SimResult } from "@/src/contracts";
import { Histogram } from "./Histogram";
import { grouped, median, ms, opOf, ratePct, worstP99 } from "./runs";

// Warnings from the served-by rule (src/sim/noroute.ts): some operation never reached anything that
// can answer it. While one stands, the run has not passed, whatever the checks say.
const isUnserved = (w: string) => w.startsWith("no route:") || w.startsWith("unserved:");
// Only the stopping node is swapped for its board label: a blanket id swap would also rewrite short
// ids inside ordinary words.
const nameStop = (w: string, labelOf?: (nodeId: string) => string) =>
  w.replace(/^no route: /, "").replace(/^unserved: (\S+) stops at (\S+): /, (_, op: string, id: string) => `${op} stops at ${labelOf ? labelOf(id) : id}: `);

const bestThroughput = (s: Record<string, number[]> | undefined) => {
  const keys = Object.keys(s ?? {}).filter((k) => k.endsWith(".throughputRps") && !k.startsWith("node."));
  if (!keys.length) return null;
  const key = keys.reduce((a, b) => (median(s![b]) < median(s![a]) ? b : a)); // the operation that gets least through
  return s![key];
};

// "Expected ..." and "Got ..." in the units the check is written in; without the check's definition
// we can only show the number.
function describe(r: InvariantResult, inv: Invariant | undefined): { expected: string; got: string } {
  switch (inv?.kind) {
    case "p99_below":
      return { expected: `Expected ${inv.op ? `${inv.op.replaceAll("_", " ")} ` : ""}p99 under ${ms(inv.ms)}`, got: `Got ${ms(r.actual)}` };
    case "error_rate_below":
      return { expected: `Expected error rate under ${ratePct(inv.max)}`, got: `Got ${ratePct(r.actual)}` };
    case "throughput_at_least":
      return { expected: `Expected at least ${grouped(inv.rps)} requests/s`, got: `Got ${grouped(r.actual)}/s` };
    case "monthly_cost_below":
      return { expected: `Expected monthly cost under ${gbpMonth(inv.usd)}`, got: `Got ${gbpMonth(r.actual)}` };
    case "queue_lag_below":
      return { expected: `Expected ${inv.op ? `${inv.op.replaceAll("_", " ")} ` : ""}queue lag p99 under ${ms(inv.ms)}`, got: `Got ${ms(r.actual)}` };
    default:
      return { expected: inPounds(r.label), got: `Got ${Number(r.actual.toPrecision(3))}` };
  }
}

// A latency or throughput check on an operation with no served request has no number to show.
function notMeasured(inv: Invariant | undefined, ops: SimResult["ops"] | undefined) {
  if (inv?.kind !== "p99_below" && inv?.kind !== "throughput_at_least") return false;
  const op = inv.kind === "p99_below" ? inv.op : undefined;
  const judged = op ? [ops?.[op]] : Object.values(ops ?? {});
  return judged.some((o) => (o?.errorRate ?? 0) >= 1);
}

// The one-line answer, shown at the top of the results and alone when they are folded away.
export function Verdict({ mine }: { mine: SimResult }) {
  const total = mine.invariants.length;
  const passed = mine.invariants.filter((i) => i.pass).length;
  const unserved = mine.warnings.filter(isUnserved).length;
  if (unserved > 0) return <p className="mt-1 text-lg font-semibold text-orange-800"><span aria-hidden>✗ </span>Not passed: {unserved === 1 ? "a request" : "requests"} never reached anything that can serve {unserved === 1 ? "it" : "them"}</p>;
  if (total === 0) return <p className="mt-1 text-lg font-semibold text-neutral-700">No checks on this test case</p>;
  if (passed === total) return <p className="mt-1 text-lg font-semibold text-green-800"><span aria-hidden>✓ </span>Passed: {passed} of {total} checks</p>;
  return <p className="mt-1 text-lg font-semibold text-orange-800"><span aria-hidden>✗ </span>Failed: {total - passed} of {total} checks</p>;
}

// When nothing got through, one plain sentence on where requests stop and the single next step, from
// the first unserved warning: "unserved: <op> stops at <id>: <why>; <step>" or "no route: <why>; <step>".
export function leadFor(warnings: string[], labelOf: (nodeId: string) => string = (id) => id): { why: string; step?: string } | null {
  const w = warnings.find(isUnserved);
  if (!w) return null;
  const m = /^unserved: (\S+) stops at (\S+): (.*)$/.exec(w);
  const reason = m ? m[3] : w.replace(/^no route: /, "");
  // The reasons end with what to add, after a semicolon or a full stop.
  const parts = reason.split(/; |\. /);
  const step = parts.length > 1 ? parts.pop() : undefined;
  const why = parts.join("; ").replaceAll("_", " ");
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  return { why: m ? `Requests stop at ${labelOf(m[2])}: ${why}.` : `${cap(why)}.`, ...(step ? { step: `${cap(step)}.` } : {}) };
}

// Cost means something only for a design that answered requests: no unserved operation and some
// requests served. A board with nothing behind its front door has no bill worth quoting.
export const servedAnything = (mine: SimResult) => !mine.warnings.some(isUnserved) && Object.values(mine.ops).some((o) => o.errorRate < 1);

export const COST_NOTE = "Worked out from list prices for each component instance (on-demand cloud prices in the simulator's catalogue, each with its source) and any per-call charges at this load. It is an estimate for the design you drew, not what this site costs to run.";

// Generic-profile components carry no price in the catalogue, so the bill leaves them out; say which.
export const unpricedLine = (names: string[]) =>
  `Not included: ${names.join(", ")} ${names.length === 1 ? "uses" : "use"} the generic profile, which has no price. Pick a named profile in the inspector to include ${names.length === 1 ? "it" : "them"}.`;

// The run drawer's contents. `refs` are the reference designs' results with no names or order.
// `boardWarnings` are the board's own (shapes that are not components, loose arrows); `labelOf` lets
// the unserved warnings name what the person drew instead of node ids. `showCost` false hides cost
// where nothing is costed (practice problems with no cost check would read "0.0p").
export function RunResults({ mine, refs, testCaseLabel, checks, boardWarnings = [], labelOf, showCost = true, unpriced = [] }: { mine: SimResult; refs: SimResult[]; testCaseLabel: string; checks?: Invariant[]; boardWarnings?: string[]; labelOf?: (nodeId: string) => string; showCost?: boolean; unpriced?: string[] }) {
  const p99 = worstP99(mine.samples);
  const cost = mine.samples?.monthlyCostUsd ?? [mine.monthlyCostUsd];
  const thr = bestThroughput(mine.samples);
  const refMedian = (pick: (r: SimResult) => number[] | null | undefined) => refs.map((r) => median(pick(r) ?? [])).filter(Number.isFinite);
  const unserved = mine.warnings.filter(isUnserved).map((w) => nameStop(w, labelOf));
  const rows = [...mine.invariants].sort((a, b) => Number(a.pass) - Number(b.pass)); // failures first
  const lead = leadFor(mine.warnings, labelOf);
  const costed = showCost && servedAnything(mine);
  const runs = mine.samples ? cost.length : 1;

  const checkList = (
    <ul className="mt-2 space-y-2" aria-label="Test case checks">
      {rows.map((i) => {
        const inv = checks?.find((c) => c.id === i.id);
        const unmeasured = notMeasured(inv, mine.ops);
        const ok = i.pass && !unmeasured;
        const d = describe(i, inv);
        const got = unmeasured ? "Not measured: no request was served" : d.got;
        return (
          <li key={i.id} className={`flex min-h-11 items-start gap-2 border border-l-4 px-3 py-2 text-[13px] sm:text-sm ${ok ? "border-green-700 bg-green-50 text-green-900" : "border-orange-700 bg-orange-50 text-orange-900"}`}>
            <span aria-hidden className="font-semibold">{ok ? "✓" : "✗"}</span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:gap-x-2">
              <span>{d.expected}</span>
              <span className="hidden sm:inline" aria-hidden>·</span>
              <span className="font-mono tabular-nums">{got}</span>
            </span>
            <span className="text-xs font-semibold">{ok ? "Passed" : "Failed"}<span className="sr-only"> check</span></span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      <p className="text-sm font-medium">{testCaseLabel}</p>
      <Verdict mine={mine} />
      {lead ? (
        <>
          <div className="mt-2 border-l-4 border-orange-700 bg-orange-50 px-3 py-2 text-sm text-orange-900" aria-label="What to do next" role="group">
            <p>{lead.why}</p>
            {lead.step && <p className="mt-1 font-semibold">{lead.step}</p>}
          </div>
          <details className="mt-2">
            <summary className="min-h-11 cursor-pointer py-2 text-sm text-[#004add]">Details</summary>
            <ul className="space-y-1 text-sm text-orange-900" aria-label="Problems on your board">
              {unserved.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
            {checkList}
          </details>
        </>
      ) : (
        checkList
      )}
      {/* Shapes that are not components and loose arrows: worth knowing, never the headline. */}
      {boardWarnings.length > 0 && <p className="mt-2 text-xs text-neutral-600" aria-label="Ignored on your board">Not counted: {boardWarnings.map((w) => w.replace(/\.$/, "")).join("; ")}.</p>}
      {costed && (
        <p className="mt-3 text-sm">
          Estimated cloud bill for this design: <span className="font-mono tabular-nums">{gbpMonth(median(cost))}</span> a month
          <span className="mt-0.5 block text-xs text-neutral-600">{COST_NOTE}</span>
          {unpriced.length > 0 && <span className="mt-0.5 block text-xs text-neutral-600">{unpricedLine(unpriced)}</span>}
        </p>
      )}
      <details className="mt-2">
        <summary className="min-h-11 cursor-pointer py-2 text-sm text-[#004add]">Show the spread</summary>
        <div className="mt-2 grid gap-4 sm:grid-cols-3">
          {p99 && <Histogram title={`Slowest 1% (${opOf(p99.key)}), p99`} values={p99.values} mine={median(p99.values)} ticks={refMedian((r) => worstP99(r.samples)?.values)} format={ms} />}
          {costed && <Histogram title="Estimated cloud bill a month" values={cost.map((c) => c)} mine={median(cost)} ticks={refMedian((r) => r.samples?.monthlyCostUsd)} format={gbpMonth} />}
          {thr && <Histogram title="Throughput, requests/s" values={thr} mine={median(thr)} ticks={refMedian((r) => bestThroughput(r.samples))} format={(v) => `${Math.round(v)}/s`} />}
        </div>
        <p className="mt-2 text-xs text-neutral-600">
          From {runs} seeded {runs === 1 ? "run" : "runs"}. Blue: your design.{refs.length > 0 && ` Grey dashed ticks: ${refs.length === 1 ? "a reference design" : `${refs.length} reference designs`}, unnamed until you submit.`}
        </p>
      </details>
    </div>
  );
}
