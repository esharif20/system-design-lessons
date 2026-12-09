import { describe, expect, it } from "vitest";
import { validateSimResult } from "./validate";

const ok = {
  version: 1, method: "des", graphHash: "h", testCaseId: "t", seed: 1,
  ops: { read: { count: 1, meanMs: 1, p50Ms: 1, p95Ms: 1, p99Ms: 1, throughputRps: 1, errorRate: 0, histogram: { binEdgesMs: [0, 1], counts: [1] } } },
  nodes: [{ id: "a", utilisation: 0.5, throughputRps: 1, bottleneck: true }],
  monthlyCostUsd: 0, invariants: [], warnings: [],
};

describe("validateSimResult", () => {
  it("accepts a well-formed result", () => expect(() => validateSimResult(ok)).not.toThrow());
  it("rejects non-finite numbers and bad histograms", () => {
    expect(() => validateSimResult({ ...ok, monthlyCostUsd: Infinity })).toThrow();
    expect(() => validateSimResult({ ...ok, ops: { read: { ...ok.ops.read, histogram: { binEdgesMs: [0], counts: [1] } } } })).toThrow();
  });
});
