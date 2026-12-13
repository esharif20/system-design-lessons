import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { USD_PER_GBP } from "@/src/contracts/money";
import { loadScenario } from "@/src/content";
import { listSlices } from "@/src/content/slices";
import { analyse } from "./analytical";
import { billFor, egressOf, withBudgetFor } from "./bill";
import { simulate } from "./des";

const graph = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "go", params: { instances: 2 } },
    { id: "cache", type: "cache", profile: "redis", params: {} },
    { id: "files", type: "object_store", profile: "s3", params: {} },
  ],
  edges: [{ id: "a", from: "c", to: "app" }, { id: "b", from: "app", to: "cache" }, { id: "d", from: "app", to: "files" }],
});
const tc = (rps: number, replyBytes?: number, cells?: number, peakToAverage = 1) =>
  TestCase.parse({ peakToAverage, id: "t", label: "t", seed: 1, load: { rps, durationS: 10, operations: [{ name: "get", share: 1, kind: "read", ...(replyBytes && { replyBytes }) }] }, invariants: [{ id: "b", kind: "monthly_cost_below", usd: 1000 }], ...(cells && { cells }) });

describe("the bill", () => {
  it("adds up: each line, the cell, the cells, the data and the total", () => {
    const b = billFor(graph, tc(100, 1000, 10));
    for (const l of b.lines) expect(l.count * l.unitGbp).toBeCloseTo(l.totalGbp, 9);
    expect(b.lines.reduce((t, l) => t + l.totalGbp, 0)).toBeCloseTo(b.cellGbp, 9);
    expect(b.cells).toBe(10);
    expect(b.cellsGbp).toBeCloseTo(b.cellGbp * 10, 6);
    expect(b.egress.gb * b.egress.unitGbp).toBeCloseTo(b.egress.totalGbp, 6);
    expect(b.totalGbp).toBeCloseTo(b.cellsGbp + b.egress.totalGbp, 9);
    expect(b.lines.map((l) => [l.box, l.product])).toEqual([["app", "c7g.xlarge"], ["cache", "cache.m7g.large"], ["files", "Storage"], ["files", "s3 reads"]]);
  });
  it("is what both simulators say the design costs", () => {
    const t = tc(100, 1000, 10);
    const { totalGbp } = billFor(graph, t);
    expect(analyse(graph, t).monthlyCostUsd / USD_PER_GBP).toBeCloseTo(totalGbp, 1);
    expect(simulate(graph, t, { maxRequests: 500 }).monthlyCostUsd / USD_PER_GBP).toBeCloseTo(totalGbp, 1);
  });
  it("charges data out by London's price steps, and nothing where no reply size is given", () => {
    const bytesFor = (gb: number) => (gb * 1024 ** 3) / (730 * 3600);
    expect(egressOf(tc(1)).usd).toBe(0);
    expect(egressOf(tc(1, bytesFor(10_240))).usd).toBeCloseTo(10_240 * 0.09, 4);
    expect(egressOf(tc(1, bytesFor(204_800))).usd).toBeCloseTo(10_240 * 0.09 + 40_960 * 0.085 + 102_400 * 0.07 + 51_200 * 0.05, 3);
  });
  it("moves a budget with the data a bigger load sends out, and with nothing else", () => {
    const [was, now] = [tc(100, 1000), tc(200, 1000)];
    const usd = (t: TestCase) => (t.invariants[0].kind === "monthly_cost_below" ? t.invariants[0].usd : NaN);
    expect(usd(withBudgetFor(was, now))).toBeCloseTo(1000 + egressOf(now).usd - egressOf(was).usd, 6);
    expect(withBudgetFor(tc(100), tc(200))).toEqual(tc(200));
  });
  it("prices machines at the peak, and what is paid per use at the average", () => {
    const [peak, avg, usual] = [1, 4, undefined].map((r) => billFor(graph, { ...tc(400, 1000, 10), peakToAverage: r }));
    const rent = (b: typeof peak) => b.lines.filter((l) => l.unit !== "million calls");
    expect(rent(avg)).toEqual(rent(peak));
    const calls = (b: typeof peak) => b.lines.find((l) => l.unit === "million calls")!;
    expect([calls(peak).averagePerS, calls(avg).averagePerS]).toEqual([400, 100]);
    expect(calls(avg).totalGbp).toBeCloseTo(calls(peak).totalGbp / 4, 6);
    expect([peak.egress.averagePerS, avg.egress.averagePerS]).toEqual([4000, 1000]); // all ten cells
    expect(avg.egress.gb).toBeCloseTo(peak.egress.gb / 4, 6);
    expect(usual.peakToAverage).toBe(3);
  });
  it("charges every design of a problem the same for its data, and prices every box but the client", () => {
    for (const s of listSlices()) {
      const x = loadScenario(`${s.id}.staff`);
      const bills = x.referenceSolutions.map((r) => billFor(r.graph, x.testCases[0]));
      expect(new Set(bills.map((b) => b.egress.totalGbp)).size, s.id).toBe(1);
      expect(bills[0].egress.gb, s.id).toBeGreaterThan(0);
      const best = x.referenceSolutions.at(-1)!.graph;
      for (const n of best.nodes.filter((n) => n.type !== "client")) expect(bills.at(-1)!.lines.some((l) => l.box === n.id), `${s.id}: ${n.id}`).toBe(true);
    }
  });
});
