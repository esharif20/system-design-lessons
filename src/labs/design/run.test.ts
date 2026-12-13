import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase, type GraphEdge, type GraphNode } from "@/src/contracts";
import { simulate } from "@/src/sim";
import { faultChoices, faultFromProbe, findings, runForReal } from "./run";

const node = (id: string, type: GraphNode["type"], params: Record<string, number> = {}, profile = "generic"): GraphNode => ({ id, type, profile, params });
const edge = (id: string, from: string, to: string, extra: Partial<GraphEdge> = {}): GraphEdge => ({ id, from, to, protocol: "http1_json", fanout: 1, order: 0, async: false, ...extra });
const graph = (nodes: GraphNode[], edges: GraphEdge[]): DesignGraph => DesignGraph.parse({ version: 1, nodes, edges });
const tc = (rps = 200, readShare = 0.9): TestCase =>
  TestCase.parse({
    id: "base",
    label: "base",
    seed: 1,
    load: { rps, durationS: 10, operations: [{ name: "get", share: readShare, kind: "read" }, { name: "put", share: 1 - readShare, kind: "write" }] },
  });
const opts = { requests: 20_000 };

// client -> lb -> app (cache-aside: cache, then db on a miss)
const cached = graph(
  [node("c", "client", {}, "browser"), node("lb", "load_balancer"), node("app", "app_server", { instances: 3 }), node("cache", "cache", { capacityKeys: 1000 }), node("db", "database")],
  [edge("e1", "c", "lb"), edge("e2", "lb", "app"), edge("e3", "app", "cache"), edge("e4", "app", "db", { order: 1, missOf: "e3" })],
);

describe("runForReal", () => {
  it("is the same run for the same seed", () => {
    const a = runForReal(cached, tc(), 7, opts);
    const b = runForReal(cached, tc(), 7, opts);
    expect(b.nodes).toEqual(a.nodes);
    expect(b.edges).toEqual(a.edges);
    expect(runForReal(cached, tc(), 8, opts).nodes.find((n) => n.id === "cache")!.cache!.hitRate).not.toBe(a.nodes.find((n) => n.id === "cache")!.cache!.hitRate);
  });

  it("a cache in front of the database cuts the database's reads by the measured hit rate", () => {
    const r = runForReal(cached, tc(), 1, opts);
    const cache = r.nodes.find((n) => n.id === "cache")!;
    const db = r.nodes.find((n) => n.id === "db")!;
    const hit = cache.cache!.hitRate;
    expect(hit).toBeGreaterThan(0.2);
    expect(hit).toBeLessThan(0.99);
    // Every read reaches the cache; only the misses go on to the database.
    expect(db.arrived.reads).toBeCloseTo(cache.arrived.reads * (1 - hit), 0);
    expect(db.arrived.writes).toBeCloseTo(cache.arrived.writes, 5);
    // No keys were given, so they were picked to give the model's rate, and the run says so.
    expect(cache.cache!.basis).toBe("rate");
    expect(Math.abs(hit - cache.cache!.modelHitRate)).toBeLessThan(0.03);
    expect(r.notes.join()).toContain("picked keys that give the model's 80%");
  });

  it("finds the size that gives the stated rate when the keys are known and the size is not", () => {
    const unsized = { ...cached, nodes: cached.nodes.map((n) => (n.id === "cache" ? { ...n, params: {} } : n)) };
    const c = runForReal(unsized, tc(), 1, { ...opts, traffic: { keyspace: 20_000, skew: 1 } }).nodes.find((n) => n.id === "cache")!.cache!;
    expect(c.basis).toBe("keys");
    expect(c.capacity).toBeGreaterThan(2_000);
    expect(Math.abs(c.hitRate - 0.8)).toBeLessThan(0.03);
  });

  it("uses the problem's traffic when it has one, and more keys than the cache holds lowers the hit rate", () => {
    const narrow = runForReal(cached, tc(), 1, { ...opts, traffic: { keyspace: 2000, skew: 1 } });
    const wide = runForReal(cached, tc(), 1, { ...opts, traffic: { keyspace: 500_000, skew: 1 } });
    expect(narrow.nodes.find((n) => n.id === "cache")!.cache!.basis).toBe("size");
    expect(narrow.nodes.find((n) => n.id === "cache")!.cache!.hitRate).toBeGreaterThan(wide.nodes.find((n) => n.id === "cache")!.cache!.hitRate);
  });

  it("spreads an app server's requests over its instances in turn", () => {
    const app = runForReal(cached, tc(), 1, opts).nodes.find((n) => n.id === "app")!;
    expect(app.perInstance).toHaveLength(3);
    const [a, b, c] = app.perInstance!;
    expect(Math.max(a, b, c) - Math.min(a, b, c)).toBeLessThan(0.1);
    expect(a + b + c).toBeCloseTo(200, 0);
  });

  it("a queue with fewer consumers than it needs shows lag growing; enough consumers keep up", () => {
    const q = (consumers: number) =>
      graph(
        [node("c", "client", {}, "browser"), node("q", "queue", { consumers, partitions: 8 }), node("db", "database", { serviceMs: 20, concurrency: 8 })],
        [edge("e1", "c", "q"), edge("e2", "q", "db")],
      );
    // 200 messages a second at 20 ms each is 4 in hand at once, and the network takes a little more.
    const few = runForReal(q(1), tc(200), 1, opts).nodes.find((n) => n.id === "q")!.queue!;
    const many = runForReal(q(8), tc(200), 1, opts).nodes.find((n) => n.id === "q")!.queue!;
    expect(few.growing).toBe(true);
    expect(few.lag.at(-1)!).toBeGreaterThan(few.lag[5]);
    expect(many.growing).toBe(false);
    expect(findings(runForReal(q(1), tc(200), 1, opts), q(1)).find((f) => f.id === "q")!.level).toBe("bad");
  });

  it("a killed node's traffic moves to its siblings", () => {
    const g = graph(
      [node("c", "client", {}, "browser"), node("lb", "load_balancer"), node("a1", "app_server"), node("a2", "app_server"), node("db", "database")],
      [edge("e1", "c", "lb"), edge("e2", "lb", "a1"), edge("e3", "lb", "a2"), edge("e4", "a1", "db"), edge("e5", "a2", "db")],
    );
    const r = runForReal(g, tc(), 1, { ...opts, fault: { kind: "kill", nodeId: "a1" } });
    const a1 = r.nodes.find((n) => n.id === "a1")!;
    const a2 = r.nodes.find((n) => n.id === "a2")!;
    expect(a1.arrived.reads + a1.arrived.writes).toBeCloseTo(100, 0);
    expect(a2.arrived.reads + a2.arrived.writes).toBeCloseTo(100, 0);
    expect(a1.after!.arrived.reads + a1.after!.arrived.writes).toBe(0);
    expect(a2.after!.arrived.reads + a2.after!.arrived.writes).toBeCloseTo(200, 0);
    expect(a1.down).toBe(true);
    // One instance of three killed: the other two share its load.
    const inst = runForReal(cached, tc(), 1, { ...opts, fault: { kind: "kill", nodeId: "app", instances: 1 } }).nodes.find((n) => n.id === "app")!;
    expect(inst.perInstance!.slice(0, 2).every((x) => Math.abs(x - 100) < 0.1)).toBe(true);
    expect(inst.perInstance![2]).toBe(0);
  });

  it("a 10x spike multiplies arrivals after the fault, and a slow database has a tenth of the capacity", () => {
    const spike = runForReal(cached, tc(), 1, { ...opts, fault: { kind: "spike" } }).nodes.find((n) => n.id === "lb")!;
    expect(spike.after!.arrived.reads + spike.after!.arrived.writes).toBeCloseTo(2000, -1);
    const plain = runForReal(cached, tc(), 1, opts).nodes.find((n) => n.id === "db")!;
    const slow = runForReal(cached, tc(), 1, { ...opts, fault: { kind: "slow", nodeId: "db" } }).nodes.find((n) => n.id === "db")!;
    expect(slow.capacity!).toBeCloseTo(plain.capacity! / 10, 5);
  });

  it("leaves default runs unchanged", () => {
    const before = JSON.stringify(cached);
    const plain = simulate(cached, tc(), { seed: 1 });
    const r = runForReal(cached, tc(), 1, opts);
    expect(JSON.stringify(cached)).toBe(before);
    expect(r.model).toEqual(plain);
    expect(simulate(cached, tc(), { seed: 1 })).toEqual(plain);
  });

  it("says what the model assumed and what the engines measured, in plain words", () => {
    const f = findings(runForReal(cached, tc(), 1, { ...opts, traffic: { keyspace: 100_000, skew: 1 } }), cached);
    const cache = f.find((x) => x.id === "cache")!;
    expect(cache.line).toMatch(/^cache answered \d+% of reads, not the \d+% the model assumes\. Its misses send db/);
    expect(f.find((x) => x.id === "db")!.line).toMatch(/reads and .* writes a second/);
  });

  it("turns Break it probes and the board into faults", () => {
    expect(faultFromProbe(cached, { failures: [{ nodeId: "x", nodeType: "database", atS: 1, durationS: 1, kind: "slow", factor: 5 }] })).toEqual({ kind: "slow", nodeId: "db", factor: 5 });
    expect(faultFromProbe(cached, { failures: [], burst: { atS: 1, durationS: 2, multiplier: 10 } })).toEqual({ kind: "spike", multiplier: 10 });
    expect(faultChoices(cached).map((c) => c.id)).toEqual(["kill", "spike", "slow"]);
    expect(faultChoices(cached)[0].fault).toEqual({ kind: "kill", nodeId: "app", instances: 1 });
  });
});

// A limiter used to count requests and let every one through (GH-122 review).
describe("a rate limiter in Run for real", () => {
  const limited = (params = { rps: 100 }) => graph(
    [node("c", "client", {}, "browser"), node("rl", "rate_limiter", params), node("app", "app_server", { instances: 4 }), node("db", "database")],
    [edge("e1", "c", "rl"), edge("e2", "rl", "app"), edge("e3", "app", "db")],
  );
  const of = (r: ReturnType<typeof runForReal>, id: string) => r.nodes.find((n) => n.id === id)!;
  const arrived = (r: ReturnType<typeof runForReal>, id: string) => of(r, id).arrived.reads + of(r, id).arrived.writes;

  it("turns away what is over its limit, so the boxes behind it get only the rest", () => {
    const r = runForReal(limited(), tc(400), 1, opts);
    expect(arrived(r, "rl")).toBeCloseTo(400, 0);
    expect(arrived(r, "app") / 100).toBeCloseTo(1, 1);
    expect(arrived(r, "db")).toBeCloseTo(arrived(r, "app"), 5);
    expect(of(r, "rl").refused).toBeCloseTo(400 - arrived(r, "app"), 5);
    expect(findings(r, limited()).find((f) => f.id === "rl")).toMatchObject({ level: "warn", model: "limit of 100/s", line: expect.stringMatching(/^rl refused \d+ of 400 requests a second; the rest went on\.$/) });
  });

  it("refuses the share the simulator does", () => {
    for (const rps of [60, 110, 250]) {
      const r = runForReal(limited(), tc(rps), 3, opts);
      const sim = simulate(limited(), { ...tc(rps), load: { ...tc(rps).load, durationS: 100 } }, { seed: 3, maxRequests: 20_000 });
      const failed = sim.ops.get.errorRate * 0.9 + sim.ops.put.errorRate * 0.1;
      expect(Math.abs((of(r, "rl").refused ?? 0) / rps - failed), `${rps}/s`).toBeLessThan(0.03);
    }
  });

  it("gives each caller a limit of their own where the load counts callers", () => {
    const load = tc(400);
    const many = TestCase.parse({ ...load, load: { ...load.load, operations: [{ name: "get", share: 1, kind: "read", clients: 20 }] } });
    expect(of(runForReal(limited(), many, 1, opts), "rl").refused).toBe(0); // 20 a second each
    const one = TestCase.parse({ ...load, load: { ...load.load, operations: [{ name: "get", share: 1, kind: "read", clients: 1 }] } });
    expect(of(runForReal(limited(), one, 1, opts), "rl").refused! / 300).toBeCloseTo(1, 1);
  });

  it("stops a refused request when the app asks the limiter before the database", () => {
    const inline = graph(
      [node("c", "client", {}, "browser"), node("app", "app_server"), node("rl", "rate_limiter", { rps: 100 }), node("db", "database")],
      [edge("e1", "c", "app"), edge("e2", "app", "rl"), edge("e3", "app", "db", { order: 1 })],
    );
    const r = runForReal(inline, tc(400), 1, opts);
    expect(arrived(r, "db")).toBeCloseTo(400 - of(r, "rl").refused!, 5);
  });

  it("holds a spike back from the database", () => {
    const r = runForReal(limited(), tc(90), 1, { ...opts, fault: { kind: "spike", multiplier: 10 } });
    const db = of(r, "db").after!.arrived;
    expect((db.reads + db.writes) / 100).toBeCloseTo(1, 1);
    expect(of(r, "rl").after!.refused).toBeGreaterThan(700);
  });
});
