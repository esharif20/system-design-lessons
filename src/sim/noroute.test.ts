import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { analyse, simulate } from "./index";

const tc = TestCase.parse({
  id: "t", label: "t", seed: 1,
  load: { rps: 100, durationS: 10, operations: [{ name: "read", share: 0.8, kind: "read" }, { name: "write", share: 0.2, kind: "write" }] },
  invariants: [{ id: "p99", kind: "p99_below", ms: 150 }, { id: "err", kind: "error_rate_below", max: 0.01 }],
});
const node = (id: string, type: string, profile: string) => ({ id, type, profile });

describe("requests with nowhere to go", () => {
  it("fail every check when nothing is connected", () => {
    const g = DesignGraph.parse({ version: 1, nodes: [node("c", "client", "browser"), node("db", "database", "postgres")], edges: [] });
    for (const r of [simulate(g, tc, { maxRequests: 2000 }), analyse(g, tc)]) {
      expect(r.invariants.map((i) => i.pass)).toEqual([false, false]);
      expect(r.ops.read.errorRate).toBe(1);
      expect(r.warnings.some((w) => w.startsWith("no route: nothing carries read"))).toBe(true);
    }
  });
  it("fail only the operations no client arrow carries", () => {
    const g = DesignGraph.parse({ version: 1, nodes: [node("c", "client", "browser"), node("db", "database", "postgres")], edges: [{ id: "e", from: "c", to: "db", ops: ["read"] }] });
    const r = simulate(g, tc, { maxRequests: 2000 });
    expect(r.ops.write.errorRate).toBe(1);
    expect(r.ops.read.errorRate).toBeLessThan(1);
    expect(r.invariants.find((i) => i.id === "err")!.actual).toBeGreaterThanOrEqual(0.2);
  });
  it("leave a connected design alone", () => {
    const g = DesignGraph.parse({ version: 1, nodes: [node("c", "client", "browser"), node("db", "database", "postgres")], edges: [{ id: "e", from: "c", to: "db" }] });
    expect(simulate(g, tc, { maxRequests: 2000 }).warnings.some((w) => w.startsWith("no route"))).toBe(false);
  });
});
