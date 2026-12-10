import { describe, expect, it } from "vitest";
import { type DesignGraph, Problem, type TestCase } from "@/src/contracts";
import { cacheAside, problem, result } from "./__fixtures__/problem";
import type { Sim } from "./feedback";
import { predictResult, spotResult } from "./questions";

// The fake simulator: the spike case and any cold cache are slow.
const sim: Sim = {
  simulate: (g: DesignGraph, tc: TestCase) => {
    const cold = g.nodes.some((n) => n.type === "cache" && n.params.hitRate === 0.2);
    return result({ testCaseId: tc.id, p99: tc.id.startsWith("spike") || cold ? 300 : 40 });
  },
};

const predict = Problem.parse({ ...problem, format: "predict", predict: { op: "read", bands: [{ testCase: "main", low: 20, high: 60 }, { testCase: "spike", low: 50, high: 150 }] } });
const spot = Problem.parse({
  ...problem,
  format: "failure",
  start: cacheAside, // the cold probe needs a cache to patch
  params: {},
  approaches: [],
  wrong: [],
  spot: {
    promptMd: "What breaks?",
    answer: "spike-slow",
    probes: [{ id: "cold", label: "Cold", lessonMd: "Cold.", patch: [{ nodeType: "cache", params: { hitRate: 0.2 } }] }],
    options: [
      { id: "spike-slow", label: "The spike is slow", claim: { kind: "fails", testCase: "spike", invariants: ["p99"] }, whyMd: "Yes: %{spike.p99} ms." },
      { id: "main-slow", label: "Main is slow", claim: { kind: "fails", invariants: ["p99"] }, whyMd: "No: %{p99} ms." },
      { id: "cold-ok", label: "Cold is fine", claim: { kind: "fails", probe: "cold", invariants: [] }, whyMd: "No: %{cold.p99} ms." },
    ],
  },
});

describe("predictResult", () => {
  it("scores each guess against its band and returns the real p99 and mean", () => {
    const { rows } = predictResult(sim, predict, { main: 45, spike: 400 });
    expect(rows.map((r) => [r.testCase, r.actual, r.inBand])).toEqual([["main", 40, true], ["spike", 300, false]]);
    expect(rows[0].meanMs).toBe(20);
    expect(predictResult(sim, predict, {}).rows[0].inBand).toBe(false);
    expect(() => predictResult(sim, problem, {})).toThrow(/not a predict problem/);
  });
});

describe("spotResult", () => {
  it("marks the choice, says which options hold, and explains each with numbers", () => {
    const r = spotResult(sim, spot, "main-slow");
    expect(r.correct).toBe(false);
    expect(r.answer).toBe("spike-slow");
    expect(r.options.map((o) => [o.id, o.holds])).toEqual([["spike-slow", true], ["main-slow", false], ["cold-ok", false]]);
    expect(r.options.map((o) => o.whyMd)).toEqual(["Yes: 300 ms.", "No: 40 ms.", "No: 300 ms."]);
    expect(r.notes[0]).toMatch(/^Approximation:/);
    expect(spotResult(sim, spot, "spike-slow").correct).toBe(true);
  });
});
