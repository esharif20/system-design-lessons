// queue_lag_below with an `op`: one operation's own wait, where a queue's p99 over all its work hides it.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { analyse, monteCarlo, simulate } from "./index";
import { validateSimResult } from "./validate";

const node = (id: string, type: string, params = {}) => ({ id, type, profile: type === "client" ? "browser" : "generic", params });
const edge = (from: string, to: string, ops?: string[]) => ({ id: `${from}-${to}`, from, to, protocol: "inproc", ...(ops && { ops }) });
const ends = [node("client", "client"), node("app", "app_server", { concurrency: 64, serviceMs: 1 }), node("db", "database", { concurrency: 64, serviceMs: 1 })];
// `sale` is given more than its worker can do; `code` is a trickle.
const apart = DesignGraph.parse({
  version: 1,
  nodes: [...ends, node("slow", "queue", { consumers: 1 }), node("fast", "queue", { consumers: 1 }), node("w1", "worker", { concurrency: 1, serviceMs: 20 }), node("w2", "worker", { concurrency: 1, serviceMs: 20 })],
  edges: [edge("client", "app"), edge("app", "slow", ["sale"]), edge("app", "fast", ["code"]), edge("slow", "w1"), edge("fast", "w2"), edge("w1", "db"), edge("w2", "db")],
});
const together = DesignGraph.parse({
  version: 1,
  nodes: [...ends, node("slow", "queue", { consumers: 1 }), node("w1", "worker", { concurrency: 1, serviceMs: 20 })],
  edges: [edge("client", "app"), edge("app", "slow"), edge("slow", "w1"), edge("w1", "db")],
});
const tc = (invariants: object[]) => TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps: 80, durationS: 60, warmupS: 5, operations: [{ name: "sale", share: 0.95, kind: "write" }, { name: "code", share: 0.05, kind: "write" }] }, invariants });
const all = { id: "lag", kind: "queue_lag_below", ms: 60_000 };
const code = { id: "code_lag", kind: "queue_lag_below", op: "code", ms: 1000 };
const engines = { simulate: (g: DesignGraph, t: TestCase) => simulate(g, t), analyse: (g: DesignGraph, t: TestCase) => analyse(g, t), monteCarlo: (g: DesignGraph, t: TestCase) => monteCarlo(g, t, { runs: 3, maxRequests: 3000 }) };

describe.each(Object.entries(engines))("queue_lag_below for one operation, by %s", (_, run) => {
  it("passes an operation with a queue of its own, and fails one behind the other's backlog", () => {
    const [a, b] = [run(apart, tc([all, code])), run(together, tc([all, code]))];
    expect(a.invariants[1]).toMatchObject({ id: "code_lag", pass: true, threshold: 1000, label: "queue lag p99 code below 1000 ms" });
    expect(a.opLagMs!.code.p99Ms).toBe(a.invariants[1].actual);
    expect(a.queueLagMs!.p99Ms).toBeGreaterThan(5000); // the sale's own wait is still long
    expect(b.invariants[1].pass).toBe(false);
    for (const r of [a, b]) expect(() => validateSimResult(r)).not.toThrow();
  });
  it("reports it only when a check asks, and changes nothing else", () => {
    const [without, withIt] = [run(apart, tc([all])), run(apart, tc([all, code]))];
    expect(without).not.toHaveProperty("opLagMs");
    const { opLagMs, invariants, ...rest } = withIt;
    const { invariants: before, ...same } = without;
    expect(rest).toEqual(same);
    expect(invariants[0]).toEqual(before[0]);
    expect(Object.keys(opLagMs!)).toEqual(["code"]);
  });
});

it("passes an operation nothing puts off, and fails one that never got through", () => {
  const direct = DesignGraph.parse({ version: 1, nodes: ends, edges: [edge("client", "app"), edge("app", "db")] });
  expect(simulate(direct, tc([code])).invariants[0]).toMatchObject({ pass: true, actual: 0, label: "queue lag p99 code below 1000 ms (nothing puts it off in this design)" });
  const nowhere = { ...together, edges: together.edges.filter((e) => e.to !== "db") };
  expect(simulate(nowhere, tc([code])).invariants[0].pass).toBe(false);
});
