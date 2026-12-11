import { describe, expect, it } from "vitest";
import type { DesignGraph, FollowUp, OpCounts, SimResult } from "@/src/contracts";
import { loadHidden } from "@/src/content/hidden";
import { fill, pickFollowUps } from "./followUps";

const graph: DesignGraph = {
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "generic", params: {} },
    { id: "db", type: "database", profile: "generic", label: "Shop database", params: {} },
    { id: "app", type: "app_server", profile: "generic", params: {} },
  ],
  edges: [],
};
const run = (util: number, p99: number, err = 0): SimResult => ({
  version: 1, method: "des", graphHash: "h", testCaseId: "t", seed: 1, monthlyCostUsd: 0, invariants: [], warnings: [],
  nodes: [{ id: "db", utilisation: util, throughputRps: 1, bottleneck: true }, { id: "app", utilisation: 0.2, throughputRps: 1, bottleneck: false }],
  ops: { read: { count: 1, meanMs: 1, p50Ms: 1, p95Ms: 1, p99Ms: p99, throughputRps: 1, errorRate: err, histogram: [] as never } },
});
const fu = (id: string, trigger: FollowUp["trigger"], question = id): FollowUp => ({ id, trigger, question, good: "g", level: "mid" });

describe("pickFollowUps", () => {
  it("fills slots from the worst run and names the node by its label", () => {
    const out = pickFollowUps([fu("u", { kind: "utilisation", above: 0.8 }, "{node} at {util}% in “{case}”")], { graph, runs: [{ label: "Peak", result: run(0.9, 50) }, { label: "Spike", result: run(1.12, 50) }] });
    expect(out[0].text).toBe("Shop database at 112% in “Spike”");
  });

  it("asks triggered ones first, tops up with fallbacks to two, and stops at three", () => {
    const list = [fu("a1", { kind: "always" }), fu("p", { kind: "p99", above: 100 }), fu("a2", { kind: "always" })];
    expect(pickFollowUps(list, { graph, runs: [{ label: "x", result: run(0.5, 300) }] }).map((f) => f.id)).toEqual(["p", "a1"]);
    expect(pickFollowUps(list, { graph, runs: [{ label: "x", result: run(0.5, 30) }] }).map((f) => f.id)).toEqual(["a1", "a2"]);
    const many = ["1", "2", "3", "4"].map((i) => fu(i, { kind: "has_node", nodeType: "database" }));
    expect(pickFollowUps(many, { graph })).toHaveLength(3);
  });

  it("checks node presence, error rates, op filters and node-type filters", () => {
    const r = [{ label: "x", result: run(0.95, 300, 0.05) }];
    expect(pickFollowUps([fu("q", { kind: "has_node", nodeType: "queue" })], { graph })).toEqual([]);
    expect(pickFollowUps([fu("q", { kind: "lacks_node", nodeType: "cache" }, "no {node}")], { graph })[0].text).toBe("no cache");
    expect(pickFollowUps([fu("e", { kind: "error_rate", above: 0.01 }, "{errors}%")], { graph, runs: r })[0].text).toBe("5%");
    expect(pickFollowUps([fu("o", { kind: "p99", above: 100, op: "write" })], { graph, runs: r })).toEqual([]);
    expect(pickFollowUps([fu("n", { kind: "utilisation", above: 0.8, nodeType: "app_server" })], { graph, runs: r })).toEqual([]);
  });

  it("checks a model's counts against the budget", () => {
    const counts = [{ op: "view", label: "Show a profile", kind: "read", perSecond: 1, lookups: 14, roundTrips: 1, copiesUpdated: 0, joinDepth: 0, hops: 0 }] as OpCounts[];
    expect(pickFollowUps([fu("c", { kind: "count_over", op: "view", metric: "lookups", max: 10 }, "{op}: {count} of {max}")], { counts })[0].text).toBe("Show a profile: 14 of 10");
    expect(pickFollowUps([fu("c", { kind: "count_over", op: "view", metric: "roundTrips", max: 1 })], { counts })).toEqual([]);
  });

  it("leaves no braces behind", () => {
    expect(fill("{missing} part", {})).toBe("this part");
  });

  it("asks two or three of every capstone's follow-ups, whatever the attempt", () => {
    for (const id of ["ddia-1e.1.home-timeline", "ddia-1e.1.llm-latency-budget", "ddia-1e.2.graph-or-not", "ddia-1e.2.profile-store", "ddia-1e.2.schema-evolution"]) {
      const n = pickFollowUps(loadHidden(id).followUps, {}).length;
      expect(n, id).toBeGreaterThanOrEqual(2);
      expect(n, id).toBeLessThanOrEqual(3);
    }
  });
});
