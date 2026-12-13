// The steady engine's time steps: an overloaded box nobody waits for must not blur the answers of the
// operations that never wait for it.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { analyse } from "./analytical";
import { simulate } from "./des";

const board = (workers: number) =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "c", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { serviceMs: 1, concurrency: 64 } },
      { id: "db", type: "database", profile: "generic", params: { serviceMs: 2, concurrency: 64 } },
      { id: "q", type: "queue", profile: "kafka", params: { consumers: 64, partitions: 8 } },
      { id: "w", type: "worker", profile: "generic", params: { instances: workers, concurrency: 1, serviceMs: 10 } },
      { id: "log", type: "database", profile: "generic", params: { serviceMs: 1, concurrency: 64 } },
    ],
    edges: [
      { id: "c-app", from: "c", to: "app" },
      { id: "app-db", from: "app", to: "db", ops: ["open"] },
      { id: "app-q", from: "app", to: "q", ops: ["log"] },
      { id: "q-w", from: "q", to: "w", ops: ["log"] },
      { id: "w-log", from: "w", to: "log", ops: ["log"] },
    ],
  });
const tc = TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps: 600, durationS: 60, operations: [{ name: "open", share: 0.5, kind: "read" }, { name: "log", share: 0.5, kind: "write" }] }, invariants: [{ id: "lag", kind: "queue_lag_below", ms: 2000 }] });

describe("a background worker that falls behind", () => {
  const [keeps, behind] = [analyse(board(8), tc), analyse(board(1), tc)]; // 300 a second, 100 a second each
  it("leaves the steady times of the operations that do not wait for it alone", () => {
    for (const op of ["open", "log"]) expect(behind.ops[op]).toMatchObject({ p50Ms: keeps.ops[op].p50Ms, p95Ms: keeps.ops[op].p95Ms, p99Ms: keeps.ops[op].p99Ms, meanMs: keeps.ops[op].meanMs });
  });
  it("gives the times a run gives", () => {
    const r = simulate(board(1), tc, { maxRequests: 30_000 });
    for (const op of ["open", "log"]) expect(Math.abs(behind.ops[op].p99Ms / r.ops[op].p99Ms - 1), op).toBeLessThan(0.1);
  });
  it("still shows in the queue's lag and in its own use", () => {
    expect(behind.invariants[0].pass).toBe(false);
    expect(behind.queueLagMs!.p99Ms).toBeGreaterThan(10_000);
    expect(behind.nodes.find((n) => n.id === "w")!.utilisation).toBeCloseTo(3, 1);
    expect(keeps.invariants[0].pass).toBe(true);
  });
});
