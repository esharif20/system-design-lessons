import { formatGbp } from "@/src/contracts/money";
import type { SimResult } from "@/src/contracts";
import { Histogram } from "./Histogram";
import { median, ms, opOf, worstP99 } from "./runs";

const bestThroughput = (s: Record<string, number[]> | undefined) => {
  const keys = Object.keys(s ?? {}).filter((k) => k.endsWith(".throughputRps") && !k.startsWith("node."));
  if (!keys.length) return null;
  const key = keys.reduce((a, b) => (median(s![b]) < median(s![a]) ? b : a)); // the operation that gets least through
  return s![key];
};

// The run drawer's contents. `refs` are the reference designs' results with no names or order.
export function RunResults({ mine, refs, testCaseLabel }: { mine: SimResult; refs: SimResult[]; testCaseLabel: string }) {
  const p99 = worstP99(mine.samples);
  const cost = mine.samples?.monthlyCostUsd ?? [mine.monthlyCostUsd];
  const thr = bestThroughput(mine.samples);
  const refMedian = (pick: (r: SimResult) => number[] | null | undefined) => refs.map((r) => median(pick(r) ?? [])).filter(Number.isFinite);
  return (
    <div>
      <p className="text-sm font-medium">{testCaseLabel}</p>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label="Test case checks">
        {mine.invariants.map((i) => (
          <li key={i.id} className={`border px-2 py-1 text-xs ${i.pass ? "border-green-700 bg-green-50 text-green-800" : "border-orange-700 bg-orange-50 text-orange-800"}`}>
            <span aria-hidden>{i.pass ? "✓" : "✗"} </span>
            {i.label} <span className="font-mono">({Number(i.actual.toPrecision(3))} vs {i.threshold})</span>
            <span className="sr-only">{i.pass ? " passed" : " failed"}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        {p99 && <Histogram title={`Slowest 1% (${opOf(p99.key)}), p99`} values={p99.values} mine={median(p99.values)} ticks={refMedian((r) => worstP99(r.samples)?.values)} format={ms} />}
        <Histogram title="Monthly cost" values={cost.map((c) => c)} mine={median(cost)} ticks={refMedian((r) => r.samples?.monthlyCostUsd)} format={formatGbp} />
        {thr && <Histogram title="Throughput, requests/s" values={thr} mine={median(thr)} ticks={refMedian((r) => bestThroughput(r.samples))} format={(v) => `${Math.round(v)}/s`} />}
      </div>
      {mine.warnings.length > 0 && <p className="mt-2 text-xs text-neutral-600">{mine.warnings[0]}</p>}
      <p className="mt-2 text-xs text-neutral-500">Blue: your design. Grey dashed ticks: three reference designs, unnamed until you submit.</p>
    </div>
  );
}
