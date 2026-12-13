// GH-124: what a design costs a month, as a list a person can add up: each box's machines, storage and
// calls in one cell, the cells, and the data sent out to users. The run's cost is the total of this list,
// so the two can never differ. Machines are there for the peak all month, so they are priced at it. What is
// paid per use (calls, data out, a model's tokens) is priced at average traffic: the peak over peakToAverage.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { usdToGbp } from "@/src/contracts/money";
import { EGRESS_STEPS, getProfile } from "./catalogue";
import { buildModel, computeFlows, opLoads, SECONDS_PER_MONTH, type Flows, type Model } from "./model";

// Where a problem states no ratio of its own.
export const PEAK_TO_AVERAGE = {
  ratio: 3,
  source: "https://docs.aws.amazon.com/cognito/latest/developerguide/quotas.html (AWS plans a sign-in quota with a peak-to-average ratio of 3:1; read 13 December 2026)",
};
const ratioOf = (tc: TestCase) => tc.peakToAverage ?? PEAK_TO_AVERAGE.ratio;

export type BillUnit = "machine" | "GB" | "million calls";
// `box`: the node's id. count × unitGbp = totalGbp. `averagePerS`: on calls only, the rate they are charged at.
export type BillLine = { box: string; product: string; unit: BillUnit; count: number; unitGbp: number; totalGbp: number; averagePerS?: number };
export type Bill = {
  lines: BillLine[]; // one cell
  cellGbp: number; // their sum
  cells: number;
  cellsGbp: number; // cellGbp × cells
  peakToAverage: number; // what is paid per use is priced at the peak over this
  // averagePerS: the replies a second the whole service sends on average, "data out at an average of N/s".
  egress: { averagePerS: number; gb: number; unitGbp: number; totalGbp: number }; // the whole service; unitGbp is the average over the price steps
  totalGbp: number; // cellsGbp + egress.totalGbp
  totalUsd: number;
};

const GB = 1024 ** 3;

// Data out of the whole service. The same traffic pays the same whatever the design, so it moves the
// total and never the winner.
export function egressOf(tc: TestCase): { averagePerS: number; gb: number; usd: number } {
  const cells = tc.cells ?? 1;
  const sent = tc.load.operations.filter((o) => o.replyBytes).map((o) => ({ perS: (tc.load.rps * o.share * cells) / ratioOf(tc), bytes: o.replyBytes! }));
  const gb = (sent.reduce((t, o) => t + o.perS * o.bytes, 0) * SECONDS_PER_MONTH) / GB;
  let usd = 0;
  let from = 0;
  for (const s of EGRESS_STEPS) {
    usd += Math.max(0, Math.min(gb, s.upToGb) - from) * s.usdPerGb;
    from = s.upToGb;
  }
  return { averagePerS: sent.reduce((t, o) => t + o.perS, 0), gb, usd };
}

export function bill(model: Model, flows: Flows, tc: TestCase, productOf: (box: string) => string = (box) => box): Bill {
  const lines: BillLine[] = [];
  const ratio = ratioOf(tc);
  const add = (box: string, product: string, unit: BillUnit, count: number, usd: number, averagePerS?: number) => {
    if (count > 0 && usd > 0) lines.push({ box, product, unit, count, unitGbp: usdToGbp(usd), totalGbp: count * usdToGbp(usd), ...(averagePerS !== undefined && { averagePerS }) });
  };
  for (const n of model.nodes.values()) {
    for (const l of n.rent) add(n.id, l.product, l.unit, l.count, l.usd);
    const c = flows.calls.get(n.id)!;
    const calls = (what: string, peak: number, usd: number) => add(n.id, `${productOf(n.id)} ${what}`, "million calls", ((peak / ratio) * SECONDS_PER_MONTH) / 1e6, usd * 1e6, peak / ratio);
    if (n.usdPerCall === n.usdPerWriteCall) calls("calls", c.read + c.write, n.usdPerCall);
    else {
      calls("reads", c.read, n.usdPerCall);
      calls("writes", c.write, n.usdPerWriteCall);
    }
  }
  const cells = tc.cells ?? 1;
  const out = egressOf(tc);
  const cellGbp = lines.reduce((t, l) => t + l.totalGbp, 0);
  const egress = { averagePerS: out.averagePerS, gb: out.gb, unitGbp: out.gb ? usdToGbp(out.usd / out.gb) : 0, totalGbp: usdToGbp(out.usd) };
  const cellsGbp = cellGbp * cells;
  const totalGbp = cellsGbp + egress.totalGbp;
  return { lines, cellGbp, cells, cellsGbp, peakToAverage: ratio, egress, totalGbp, totalUsd: totalGbp / usdToGbp(1) };
}

// A budget set for one load, at another: it moves by what the extra data costs to send, which no design
// can avoid, so a check at a higher load still asks about the design.
export function withBudgetFor(was: TestCase, now: TestCase): TestCase {
  const extra = egressOf(now).usd - egressOf(was).usd;
  if (!extra) return now;
  return { ...now, invariants: now.invariants.map((i) => (i.kind === "monthly_cost_below" ? { ...i, usd: i.usd + extra } : i)) };
}

// The same from a board, for a page that shows it.
export function billFor(graph: DesignGraph, tc: TestCase): Bill {
  const model = buildModel(graph);
  const profile = new Map(graph.nodes.map((n) => [n.id, getProfile(n.type, n.profile).id]));
  return bill(model, computeFlows(model, opLoads(tc)), tc, (id) => profile.get(id) ?? id);
}
