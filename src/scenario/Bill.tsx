// What a design costs a month (GH-124): the total its cost check judges, and under it the list that adds up
// to it, from the same bill() the simulators use. Shown wherever a run's results are.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { gbpMonth, usdToGbp } from "@/src/contracts/money";
import { billFor, type Bill as BillOf, type BillLine } from "@/src/sim/bill";

const grouped = (n: number, digits = 0) => n.toLocaleString("en-GB", { maximumFractionDigits: digits });
const pounds = (gbp: number) => `£${gbp.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const whole = (gbp: number) => gbpMonth(gbp / usdToGbp(1)); // as the check prints it
// Four figures, so count × price on the page gives the total beside it.
const four = (n: number) => Number(n.toPrecision(4)).toLocaleString("en-GB", { maximumFractionDigits: 6 });
const price = (gbp: number) => (gbp < 1 ? `${four(gbp * 100)}p` : pounds(gbp));
const rate = (perS: number) => `${perS >= 10 ? grouped(perS) : Number(perS.toPrecision(2))} a second on average`;

// "3 × i4i.xlarge at £222.64", "100 GB of storage at 10.19p", "394.2 million reads at 32.18p a million".
export function lineText(l: BillLine): string {
  if (l.unit === "machine") return `${grouped(l.count)} × ${l.product.replace(/ × ([\d.]+) the size$/, ", $1 times the size,")} at ${price(l.unitGbp)}`;
  if (l.unit === "GB") return `${grouped(l.count)} GB of storage at ${price(l.unitGbp)} each`;
  const what = l.product.split(" ").at(-1); // the product is the profile's id, then reads, writes or calls
  return `${four(l.count)} million ${what} at ${price(l.unitGbp)} a million${l.averagePerS === undefined ? "" : `, ${rate(l.averagePerS)}`}`;
}

// One entry a box, dearest first.
export function byBox(b: BillOf): { box: string; lines: BillLine[]; gbp: number }[] {
  const boxes = new Map<string, BillLine[]>();
  for (const l of b.lines) boxes.set(l.box, [...(boxes.get(l.box) ?? []), l]);
  return [...boxes].map(([box, lines]) => ({ box, lines, gbp: lines.reduce((t, l) => t + l.totalGbp, 0) })).sort((x, y) => y.gbp - x.gbp);
}

export const budgetOf = (tc: TestCase) => {
  const inv = tc.invariants.find((i) => i.kind === "monthly_cost_below");
  return inv?.kind === "monthly_cost_below" ? inv.usd : undefined;
};

// Each case has a load of its own, so a bill of its own: the dearest is shown, and named where they differ.
export function dearest(graph: DesignGraph, cases: readonly TestCase[]): { tc: TestCase; bill: BillOf; differ: boolean } | null {
  const all = cases.map((tc) => ({ tc, bill: billFor(graph, tc) })).sort((a, b) => b.bill.totalGbp - a.bill.totalGbp);
  if (!all.length) return null;
  return { ...all[0], differ: all[0].bill.totalGbp - all.at(-1)!.bill.totalGbp >= 0.5 };
}

// Boxes on the generic profile have no price, so the bill leaves them out; say which.
export const unpricedLine = (names: string[]) =>
  `Not included: ${names.join(", ")} ${names.length === 1 ? "uses" : "use"} the generic profile, which has no price. Pick a named profile in the inspector to include ${names.length === 1 ? "it" : "them"}.`;

export const COST_NOTE = "An estimate from list prices for the design you drew, not what this site costs to run.";

export function Bill({ graph, cases, labelOf = (id) => id }: { graph: DesignGraph; cases: readonly TestCase[]; labelOf?: (id: string) => string }) {
  const found = dearest(graph, cases);
  if (!found) return null;
  const { tc, bill, differ } = found;
  const budget = budgetOf(tc);
  const over = budget !== undefined && bill.totalUsd >= budget;
  const boxes = byBox(bill);
  const unpriced = graph.nodes.filter((n) => n.type !== "client" && n.profile === "generic").map((n) => labelOf(n.id));
  const { egress, cells, peakToAverage: ratio } = bill;
  const perUse = egress.gb > 0 || bill.lines.some((l) => l.unit === "million calls");
  const ROW = "border-t border-grid-fine align-top";
  return (
    <section aria-label="Monthly bill" data-bill className="grid gap-1">
      <p className="t-ui">
        <span className="font-semibold">Monthly bill: <span className="num">{whole(bill.totalGbp)}</span></span>
        {budget !== undefined && <span className={over ? "font-medium text-bad" : "text-muted"}>{over ? ", over the budget of " : " of a budget of "}<span className="num">{gbpMonth(budget)}</span></span>}
        {differ && <span className="text-muted">. This is the dearest load: {tc.label}</span>}
      </p>
      {boxes.length > 1 && <p className="t-ui text-muted">{labelOf(boxes[0].box)} is the dearest box, {Math.round((boxes[0].gbp / bill.cellGbp) * 100)}% of what the boxes cost.</p>}
      {unpriced.length > 0 && <p className="t-caption">{unpricedLine(unpriced)}</p>}
      <details>
        <summary className="t-ui min-h-11 cursor-pointer content-center text-accent">How it adds up</summary>
        <table className="t-ui w-full max-w-[44rem]">
          <thead className="sr-only"><tr><th scope="col">What is paid for</th><th scope="col">Cost a month</th></tr></thead>
          <tbody>
            {boxes.map((b) => (
              <tr key={b.box} className={ROW}>
                <th scope="row" className="py-2 pe-4 text-start font-medium">
                  {labelOf(b.box)}
                  {b.lines.map((l) => <span key={`${l.product}${l.unit}`} className="t-caption num block font-normal">{lineText(l)}</span>)}
                </th>
                <td className="num py-2 text-end">{pounds(b.gbp)}</td>
              </tr>
            ))}
            {cells > 1 && (
              <>
                <tr className="border-t border-ink/30 align-top"><th scope="row" className="py-2 pe-4 text-start font-semibold">One cell</th><td className="num py-2 text-end font-semibold">{pounds(bill.cellGbp)}</td></tr>
                <tr className={ROW}><th scope="row" className="py-2 pe-4 text-start font-medium">All {grouped(cells)} cells<span className="t-caption block font-normal">The run is one cell. The whole service is {grouped(cells)} like it.</span></th><td className="num py-2 text-end">{pounds(bill.cellsGbp)}</td></tr>
              </>
            )}
            {egress.gb > 0 && (
              <tr className={ROW}>
                <th scope="row" className="py-2 pe-4 text-start font-medium">
                  Data sent to users
                  <span className="t-caption num block font-normal">{grouped(egress.gb, egress.gb < 1000 ? 2 : 0)} GB at {price(egress.unitGbp)} each, {grouped(egress.averagePerS)} replies a second on average</span>
                  <span className="t-caption block font-normal">Every design pays the same for this at this load.</span>
                </th>
                <td className="num py-2 text-end">{pounds(egress.totalGbp)}</td>
              </tr>
            )}
            <tr className="border-t border-ink/30"><th scope="row" className="py-2 pe-4 text-start font-semibold">Total a month</th><td className="num py-2 text-end font-semibold">{pounds(bill.totalGbp)}</td></tr>
          </tbody>
        </table>
        <p className="t-caption mt-1 max-w-[72ch]">
          Machines are paid for all month, so you pay for enough to meet the peak.
          {perUse && ratio > 1 && ` ${egress.gb > 0 ? "Calls and data are" : "Calls are"} paid for as they are used, so they are priced at average traffic: the peak divided by ${ratio}.`} {COST_NOTE}
        </p>
      </details>
    </section>
  );
}
