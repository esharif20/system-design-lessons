import { describe, expect, it } from "vitest";
import { TestCase } from "@/src/contracts";
import { emptyOp, evaluateInvariants, histogramFromSorted, markBottlenecks, quantileSorted } from "./metrics";

describe("metrics", () => {
  it("interpolates quantiles", () => {
    expect(quantileSorted([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantileSorted([0, 10], 0.99)).toBeCloseTo(9.9, 9);
    expect(quantileSorted([], 0.5)).toBe(0);
  });
  it("bins every sample", () => {
    const xs = Float64Array.from({ length: 1000 }, (_, i) => i);
    const h = histogramFromSorted(xs, 990);
    expect(h.counts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(h.counts.length).toBe(h.binEdgesMs.length - 1);
  });
  it("marks the highest utilisation and every saturated node", () => {
    const n = markBottlenecks([
      { id: "a", utilisation: 0.3, throughputRps: 1, bottleneck: false },
      { id: "b", utilisation: 0.7, throughputRps: 1, bottleneck: false },
    ]);
    expect(n.map((x) => x.bottleneck)).toEqual([false, true]);
    expect(markBottlenecks([{ id: "a", utilisation: 1.2, throughputRps: 1, bottleneck: false }, { id: "b", utilisation: 1.5, throughputRps: 1, bottleneck: false }]).every((x) => x.bottleneck)).toBe(true);
  });
  it("checks invariants, the worst operation when none is named", () => {
    const tc = TestCase.parse({
      id: "t", label: "t", seed: 1,
      load: { rps: 10, durationS: 10, operations: [{ name: "a", share: 0.5, kind: "read" }, { name: "b", share: 0.5, kind: "write" }] },
      invariants: [
        { id: "p", kind: "p99_below", ms: 100 },
        { id: "pa", kind: "p99_below", op: "a", ms: 100 },
        { id: "e", kind: "error_rate_below", max: 0.01 },
        { id: "x", kind: "throughput_at_least", rps: 15 },
        { id: "c", kind: "monthly_cost_below", usd: 50 },
      ],
    });
    const ops = { a: { ...emptyOp(), count: 10, p99Ms: 50, throughputRps: 10 }, b: { ...emptyOp(), count: 10, p99Ms: 150, errorRate: 0.1, throughputRps: 9 } };
    const r = evaluateInvariants(tc, ops, 40);
    expect(r.map((x) => [x.id, x.pass])).toEqual([["p", false], ["pa", true], ["e", false], ["x", true], ["c", true]]);
    expect(r[0].actual).toBe(150);
    expect(r[2].actual).toBeCloseTo(0.05, 9);
  });
});
