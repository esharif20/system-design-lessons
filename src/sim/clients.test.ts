// A rate limiter counts each caller apart when the operation says how many share its traffic.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { analyse, simulate } from "./index";
import { unservedOps } from "./noroute";

const edge = (id: string, from: string, to: string, over: object = {}) => ({ id, from, to, protocol: "inproc" as const, ...over });
const graph = (over: { rps?: number; edges?: object[] } = {}) => DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "client", type: "client", profile: "browser", params: {} },
    { id: "rl", type: "rate_limiter", profile: "redis_token_bucket", params: { rps: over.rps ?? 100 } },
    { id: "counts", type: "cache", profile: "redis", params: {} },
    { id: "app", type: "app_server", profile: "go", params: { instances: 8, serviceMs: 0.5 } },
    { id: "db", type: "database", profile: "postgres", params: { replicas: 2 } },
  ],
  edges: over.edges ?? [edge("in", "client", "rl"), edge("count", "rl", "counts"), edge("admit", "rl", "app", { order: 1 }), edge("read", "app", "db")],
});
const load = (ops: { name: string; rps: number; clients?: number; kind?: "read" | "write"; servedBy?: string[] }[], over: object = {}) => {
  const rps = ops.reduce((t, o) => t + o.rps, 0);
  return TestCase.parse({
    id: "t", label: "t", failures: [], invariants: [], seed: 1, ...over,
    load: { rps, durationS: 20, warmupS: 2, operations: ops.map(({ rps: r, kind = "read", ...o }) => ({ ...o, kind, share: r / rps })) },
  });
};
const refused = (r: ReturnType<typeof simulate>, op: string) => r.ops[op].errorRate;

describe("an operation's clients at a rate limiter", () => {
  // 50 clients at 20 a second each are inside 100 each; one client at 1,000 is ten times over.
  const both = load([{ name: "normal", rps: 1000, clients: 50 }, { name: "noisy", rps: 1000, clients: 1 }]);
  it("cuts the one client over its limit and refuses nobody else", () => {
    for (const seed of [1, 2, 3]) {
      const r = simulate(graph(), { ...both, seed });
      expect(refused(r, "normal")).toBe(0);
      expect(refused(r, "noisy")).toBeGreaterThan(0.88);
      expect(refused(r, "noisy")).toBeLessThan(0.92);
    }
  });
  it("says the same in the steady state", () => {
    const r = analyse(graph(), both);
    expect(refused(r, "normal")).toBe(0);
    expect(refused(r, "noisy")).toBeCloseTo(0.9, 3);
    expect(r.warnings.join()).toContain("over a limit of 100 for each client");
  });
  it("shares a caller's traffic out, so many clients over the limit are each cut", () => {
    const each = load([{ name: "normal", rps: 2000, clients: 10 }]); // 200 a second each
    for (const run of [simulate, analyse]) expect(refused(run(graph(), each), "normal")).toBeCloseTo(0.5, 1);
  });
  it("is one shared limit for operations that do not say, as before", () => {
    const shared = load([{ name: "normal", rps: 1000 }, { name: "noisy", rps: 1000 }]);
    for (const run of [simulate, analyse]) {
      const r = run(graph(), shared);
      for (const op of ["normal", "noisy"]) expect(refused(r, op)).toBeCloseTo(0.95, 1);
      expect(r.warnings.join()).toMatch(/over a limit of 100\)/);
    }
  });
  it("changes nothing on a board with no limiter", () => {
    const g = graph({ edges: [edge("in", "client", "app"), edge("read", "app", "db")] });
    const plain = load([{ name: "normal", rps: 1000 }, { name: "noisy", rps: 1000 }]);
    expect(simulate(g, both).ops).toEqual(simulate(g, plain).ops);
  });
});

describe("a limiter's counters", () => {
  const down = { failures: [{ nodeId: "counts", atS: 5, durationS: 10, kind: "down" }] };
  const normal = { name: "normal", rps: 1000, clients: 50 };
  it("turn nobody away while they are down: each limiter goes on with its own count", () => {
    expect(refused(simulate(graph(), load([normal], down)), "normal")).toBe(0);
    const r = simulate(graph(), load([normal, { name: "noisy", rps: 1000, clients: 1 }], down));
    expect(refused(r, "normal")).toBe(0);
    expect(refused(r, "noisy")).toBeGreaterThan(0.88);
  });
  it("are not excused when the cache is where the answer comes from", () => {
    const g = graph({ edges: [edge("in", "client", "rl"), edge("look", "rl", "counts"), edge("behind", "counts", "db")] });
    expect(refused(simulate(g, load([normal], down)), "normal")).toBeGreaterThan(0.4);
  });
  it("do not serve a request by being checked", () => {
    const change = load([{ name: "change", rps: 10, kind: "write", servedBy: ["cache"] }]);
    expect(unservedOps(graph(), change).map((u) => u.op)).toEqual(["change"]);
    const written = graph({ edges: [edge("in", "client", "rl"), edge("count", "rl", "counts"), edge("admit", "rl", "app", { order: 1 }), edge("save", "app", "counts")] });
    expect(unservedOps(written, change)).toEqual([]);
  });
});

describe("what a refusal costs the limiter", () => {
  // 64 checks at once at half a millisecond each: 128,000 a second for one limiter, refused or not.
  const flood = load([{ name: "normal", rps: 1000, clients: 50 }, { name: "noisy", rps: 100_000, clients: 1 }]);
  const bigger = (instances: number) => { const g = graph(); return DesignGraph.parse({ ...g, nodes: g.nodes.map((n) => (n.id === "rl" ? { ...n, params: { ...n.params, instances } } : n)) }); };
  const busy = (r: ReturnType<typeof simulate>) => r.nodes.find((n) => n.id === "rl")!.utilisation;
  it("is a check like any other, in both engines", () => {
    const steady = busy(analyse(graph(), flood));
    expect(steady).toBeCloseTo(101_000 / 128_000, 2);
    expect(Math.abs(busy(simulate(graph(), flood, { maxRequests: 50_000 })) / steady - 1)).toBeLessThan(0.05);
  });
  it("holds everyone up once the limiter is full, and more instances make room", () => {
    const twice = load([{ name: "normal", rps: 1000, clients: 50 }, { name: "noisy", rps: 200_000, clients: 1 }]);
    const one = simulate(graph(), twice, { maxRequests: 50_000 });
    expect(busy(one)).toBeGreaterThan(1);
    const two = simulate(bigger(2), twice, { maxRequests: 50_000 });
    expect(busy(two)).toBeLessThan(0.85);
    expect(one.ops.normal.p99Ms).toBeGreaterThan(5 * two.ops.normal.p99Ms);
  });
  it("keeps one count however many instances there are, and each is paid for", () => {
    const r = simulate(bigger(4), both4);
    expect(refused(r, "normal")).toBe(0);
    expect(refused(r, "noisy")).toBeCloseTo(0.9, 1);
    expect(r.monthlyCostUsd - simulate(graph(), both4).monthlyCostUsd).toBeCloseTo(3 * 2 * 0.182 * 730, 0);
  });
  const both4 = load([{ name: "normal", rps: 1000, clients: 50 }, { name: "noisy", rps: 1000, clients: 1 }]);
});
