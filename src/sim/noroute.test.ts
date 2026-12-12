import { describe, expect, it } from "vitest";
import { DesignGraph, ScenarioPublic, TestCase } from "@/src/contracts";
import home from "@/content/ddia-1e/ch01/scenarios/home-timeline/scenario.json";
import llm from "@/content/ddia-1e/ch01/scenarios/llm-latency-budget/scenario.json";
import { analyse, analyseRaw } from "./analytical";
import { ROLE } from "./catalogue";
import { simulate, simulateRaw } from "./des";
import { unservedOps } from "./noroute";

const tc = TestCase.parse({
  id: "t", label: "t", seed: 1,
  load: { rps: 100, durationS: 10, operations: [{ name: "read", share: 0.8, kind: "read" }, { name: "write", share: 0.2, kind: "write" }] },
  invariants: [{ id: "p99", kind: "p99_below", ms: 150 }, { id: "err", kind: "error_rate_below", max: 0.01 }],
});
const node = (id: string, type: string, profile = "generic", params: Record<string, number> = {}) => ({ id, type, profile: type === "client" ? "browser" : profile, params });
const graph = (nodes: object[], edges: [string, string, object?][]) =>
  DesignGraph.parse({ version: 1, nodes, edges: edges.map(([from, to, extra], i) => ({ id: `e${i}`, from, to, ...extra })) });
const big = { instances: 8, concurrency: 64 }; // sized so nothing saturates: only the served-by rule can fail it

describe("requests with nowhere to go", () => {
  it("fail every check when nothing is connected", () => {
    const g = graph([node("c", "client"), node("db", "database", "postgres")], []);
    for (const r of [simulate(g, tc, { maxRequests: 2000 }), analyse(g, tc)]) {
      expect(r.invariants.map((i) => i.pass)).toEqual([false, false]);
      expect(r.ops.read.errorRate).toBe(1);
      expect(r.warnings.some((w) => w.startsWith("no route: nothing carries read"))).toBe(true);
      expect(r.warnings).toContain("unconnected: db has no arrows, so no request reaches it");
    }
  });
  it("fail only the operations no client arrow carries", () => {
    const g = graph([node("c", "client"), node("db", "database", "postgres")], [["c", "db", { ops: ["read"] }]]);
    const r = simulate(g, tc, { maxRequests: 2000 });
    expect(r.ops.write.errorRate).toBe(1);
    expect(r.ops.read.errorRate).toBeLessThan(1);
    expect(r.invariants.find((i) => i.id === "err")!.actual).toBeGreaterThanOrEqual(0.2);
  });
  it("leave a connected design alone", () => {
    const g = graph([node("c", "client"), node("db", "database", "postgres")], [["c", "db"]]);
    expect(simulate(g, tc, { maxRequests: 2000 }).warnings.some((w) => /^(no route|unserved|unconnected)/.test(w))).toBe(false);
  });
});

describe("roles", () => {
  it("give every component type one role", () => {
    expect(ROLE.load_balancer).toBe("forwarder");
    expect(ROLE.cdn).toBe("forwarder");
    expect(ROLE.app_server).toBe("compute");
    expect(ROLE.worker).toBe("compute");
    expect(ROLE.cache).toBe("state");
    expect(ROLE.queue).toBe("buffer");
    expect(ROLE.llm_call).toBe("external");
  });
});

// The designs from the owner's report (GH-48): each ends somewhere that holds nothing the request asks for.
const timeline = ScenarioPublic.parse(home).testCases[0];
const shouldFail: [string, DesignGraph, string][] = [
  ["client -> load balancer, plus an unconnected queue", graph([node("c", "client"), node("lb", "load_balancer"), node("q", "queue")], [["c", "lb"]]), "lb"],
  ["client -> CDN", graph([node("c", "client"), node("cdn", "cdn")], [["c", "cdn"]]), "cdn"],
  ["client -> worker", graph([node("c", "client"), node("w", "worker", "generic", big)], [["c", "w"]]), "w"],
  ["client -> app servers", graph([node("c", "client"), node("app", "app_server", "generic", big)], [["c", "app"]]), "app"],
  ["client -> app -> queue", graph([node("c", "client"), node("app", "app_server", "generic", big), node("q", "queue")], [["c", "app"], ["app", "q"]]), "q"],
  ["client -> app -> cache", graph([node("c", "client"), node("app", "app_server", "generic", big), node("k", "cache", "redis", { instances: 8 })], [["c", "app"], ["app", "k"]]), "k"],
];

describe("requests that stop before anything can serve them", () => {
  it.each(shouldFail)("%s fails in both engines and says where it stopped", (_, g, stop) => {
    for (const r of [analyse(g, timeline), simulate(g, timeline, { maxRequests: 3000 })]) {
      expect(r.invariants.some((i) => !i.pass)).toBe(true);
      for (const op of timeline.load.operations) expect(r.ops[op.name].errorRate).toBe(1);
      expect(r.warnings.some((w) => w.startsWith(`unserved: home_timeline stops at ${stop}:`))).toBe(true);
    }
    expect(unservedOps(g, timeline).every((u) => u.stoppedAt === stop)).toBe(true);
  });
  it("names the fix", () => {
    const [u] = unservedOps(shouldFail[0][1], timeline);
    expect(u).toEqual({ op: "home_timeline", stoppedAt: "lb", reason: "nothing behind it can serve home_timeline; a load balancer only passes requests on. Add an app server and a cache or database behind it" });
    expect(analyse(shouldFail[0][1], timeline).warnings).toContain("unconnected: q has no arrows, so no request reaches it");
  });
  it("a cache serves reads with a store behind it, on its own arrows or cache-aside", () => {
    const readOnly = TestCase.parse({ ...timeline, load: { ...timeline.load, operations: [{ name: "home_timeline", share: 1, kind: "read", servedBy: ["cache", "database"] }] } });
    const behind = graph([node("c", "client"), node("app", "app_server"), node("k", "cache"), node("db", "database")], [["c", "app"], ["app", "k"], ["k", "db"]]);
    const aside = DesignGraph.parse({ ...behind, edges: [{ id: "a", from: "c", to: "app" }, { id: "b", from: "app", to: "k" }, { id: "m", from: "app", to: "db", order: 1, missOf: "b" }] });
    expect(unservedOps(behind, readOnly)).toEqual([]);
    expect(unservedOps(aside, readOnly)).toEqual([]);
  });
  it("a cache alone serves only when the test case makes it the source of truth", () => {
    const g = shouldFail[5][1];
    const op = (servedBy?: string[]) => TestCase.parse({ ...tc, load: { ...tc.load, operations: [{ name: "read", share: 1, kind: "read", servedBy }] } });
    expect(unservedOps(g, op())).toHaveLength(1);
    expect(unservedOps(g, op(["cache", "database"]))[0].reason).toMatch(/no store sits behind it; add a database behind it/);
    expect(unservedOps(g, op(["cache"]))).toEqual([]);
  });
  it("a write may reach its store through a queue and a worker", () => {
    const g = graph([node("c", "client"), node("app", "app_server"), node("q", "queue"), node("w", "worker"), node("db", "database")], [["c", "app"], ["app", "q"], ["q", "w"], ["w", "db"]]);
    expect(unservedOps(g, { ...tc, load: { ...tc.load, operations: tc.load.operations.filter((o) => o.kind === "write") } })).toEqual([]);
  });
  it("an app server serves an operation only when its servedBy names app_server", () => {
    const op = (servedBy?: string[]) => TestCase.parse({ ...tc, load: { ...tc.load, operations: [{ name: "next_id", share: 1, kind: "write", servedBy }] } });
    const alone = graph([node("c", "client"), node("lb", "load_balancer"), node("app", "app_server", "generic", big)], [["c", "lb"], ["lb", "app"]]);
    expect(unservedOps(alone, op())).toHaveLength(1);
    expect(unservedOps(alone, op(["database"]))).toHaveLength(1);
    expect(unservedOps(alone, op(["app_server"]))).toEqual([]);
    expect(unservedOps(alone, op(["app_server", "database"]))).toEqual([]);
    expect(unservedOps(graph([node("c", "client"), node("w", "worker", "generic", big)], [["c", "w"]]), op(["app_server"]))[0].stoppedAt).toBe("w");
    const lbOnly = graph([node("c", "client"), node("lb", "load_balancer")], [["c", "lb"]]);
    expect(unservedOps(lbOnly, op(["app_server"]))[0].reason).toBe("nothing behind it can serve next_id; a load balancer only passes requests on. Add an app server behind it");
    const r = simulate(alone, op(["app_server"]), { maxRequests: 2000 });
    expect(r.ops.next_id.errorRate).toBe(0);
    expect(r).toEqual(simulateRaw(alone, op(["app_server"]), { maxRequests: 2000 }));
    expect(analyse(alone, op(["app_server"]))).toEqual(analyseRaw(alone, op(["app_server"])));
  });
  it("an operation that names profiles is served only by a node of one of them", () => {
    const op = (profiles?: string[]) => TestCase.parse({ ...tc, load: { ...tc.load, operations: [{ name: "hard", share: 1, kind: "read", servedBy: ["llm_call"], ...(profiles ? { profiles } : {}) }] } });
    const to = (p: string) => graph([node("c", "client"), node("app", "app_server", "go"), node("m", "llm_call", p)], [["c", "app"], ["app", "m"]]);
    expect(unservedOps(to("gemini_flash_lite"), op())).toEqual([]);
    expect(unservedOps(to("claude_sonnet"), op(["claude_sonnet"]))).toEqual([]);
    expect(unservedOps(to("gemini_flash_lite"), op(["claude_sonnet"]))).toEqual([{ op: "hard", stoppedAt: "m", reason: "gemini_flash_lite cannot answer hard well enough; send it to claude_sonnet" }]);
    const r = simulate(to("gemini_flash_lite"), op(["claude_sonnet"]), { maxRequests: 500 });
    expect(r.ops.hard.errorRate).toBe(1);
    expect(r.warnings).toContain("unserved: hard stops at m: gemini_flash_lite cannot answer hard well enough; send it to claude_sonnet");
    // Absent, the field changes nothing: the parsed test case has no key, so its hash is the same.
    expect("profiles" in op().load.operations[0]).toBe(false);
  });
  it("defaults by kind: a write needs a database or object store, not a cache", () => {
    const g = graph([node("c", "client"), node("app", "app_server"), node("k", "cache"), node("db", "database")], [["c", "app"], ["app", "k"], ["k", "db", { ops: ["read"] }]]);
    expect(unservedOps(g, tc)).toEqual([{ op: "write", stoppedAt: "k", reason: "a cache only holds copies, and no store sits behind it; add a database or object store behind it" }]);
  });
});

const scenarios = [home, llm].map((s) => ScenarioPublic.parse(s));
// The analytical layer ignores failures, so test cases with one are judged by the DES, at the
// capstone grading budget (src/progress/recordCapstone.ts): 20k requests took 30 s under load.
const verdicts = (g: DesignGraph, cases: TestCase[]) =>
  cases.map((t) => (t.failures.length ? simulate(g, t, { maxRequests: 5_000 }) : analyse(g, t)).invariants.map((i) => i.pass));

describe("chapter 1 reference solutions", () => {
  it("every operation declares what serves it", () => {
    for (const s of scenarios) for (const t of s.testCases) for (const o of t.load.operations) expect(o.servedBy, `${s.id} ${t.id} ${o.name}`).toBeDefined();
  });
  it("keep the verdicts they had before the served-by rule, in both engines", () => {
    for (const s of scenarios)
      for (const ref of s.referenceSolutions)
        for (const t of s.testCases) {
          expect(unservedOps(ref.graph, t), `${ref.id} ${t.id}`).toEqual([]);
          expect(analyse(ref.graph, t)).toEqual(analyseRaw(ref.graph, t));
          expect(simulate(ref.graph, t, { maxRequests: 2000 })).toEqual(simulateRaw(ref.graph, t, { maxRequests: 2000 }));
        }
  });

  it("pass more checks the higher they rank, and the store outage needs the cache", () => {
    for (const s of scenarios) {
      const passes = [...s.referenceSolutions].sort((x, y) => x.rank - y.rank).map((r) => verdicts(r.graph, s.testCases).flat().filter(Boolean).length);
      expect(passes, s.id).toEqual([...passes].sort((x, y) => x - y));
    }
    const s = scenarios[0];
    const outage = s.testCases.find((t) => t.id === "store-outage")!;
    const hybrid = s.referenceSolutions.find((r) => r.id === "hybrid")!.graph;
    const noCache = { ...hybrid, nodes: hybrid.nodes.filter((n) => n.id !== "cache"), edges: hybrid.edges.filter((e) => e.to !== "cache" && e.from !== "cache") };
    expect(verdicts(hybrid, [outage])).toEqual([[true, true]]);
    expect(verdicts(noCache, [outage])).toEqual([[true, false]]);
  });

  // Ablation: take away one node (with its arrows) or one arrow. Either some verdict changes, or the
  // part is listed here, with why the test cases cannot see it.
  const FRESHNESS = "fan-out keeps cached timelines fresh; the simulator measures latency, errors and cost, not how stale a timeline is (rubric r_async, r_precompute)";
  const QUALITY = "guard, plan and draft are about answer quality and safety, not latency: any one call answers `ask` inside the budget, and the grader marks them (rubric); no latency penalty is invented";
  const BLIND: Record<string, Record<string, string>> = {
    "fanout-on-read": {},
    "fanout-on-write": { "edge e_fan": FRESHNESS },
    hybrid: { "node queue": FRESHNESS, "edge e_enqueue": FRESHNESS, "edge e_fan": FRESHNESS, "edge e_celeb": FRESHNESS },
    // In the slow-drafter case a chain without plan or draft is fast enough to pass, so those
    // removals change a verdict (they are still quality parts: the rubric marks them).
    sequential: { "node guard": QUALITY, "edge e_guard": QUALITY },
    parallel: { "node guard": QUALITY, "edge e_guard": QUALITY },
    "stream-and-shrink": Object.fromEntries(["node guard", "node plan", "node draft", "edge e_guard", "edge e_plan", "edge e_draft"].map((k) => [k, QUALITY])),
  };
  it("notice every part except the listed ones", () => {
    for (const s of scenarios)
      for (const ref of s.referenceSolutions) {
        const g = ref.graph;
        const base = JSON.stringify(verdicts(g, s.testCases));
        const blind: string[] = [];
        for (const n of g.nodes) {
          const less = { ...g, nodes: g.nodes.filter((x) => x !== n), edges: g.edges.filter((e) => e.from !== n.id && e.to !== n.id) };
          if (JSON.stringify(verdicts(less, s.testCases)) === base) blind.push(`node ${n.id}`);
        }
        for (const e of g.edges) {
          const less = { ...g, edges: g.edges.filter((x) => x !== e) };
          if (JSON.stringify(verdicts(less, s.testCases)) === base) blind.push(`edge ${e.id}`);
        }
        expect(blind, ref.id).toEqual(Object.keys(BLIND[ref.id]));
      }
  });
});

// A queue holds messages and does no work. Its consumers are a box on the board, or a missing worker
// costs nothing while a drawn one limits (GH-116 reviews).
describe("a queue's arrows go to what takes its messages", () => {
  const writes = (names: string[]) => TestCase.parse({ ...tc, load: { ...tc.load, operations: names.map((name) => ({ name, share: 1 / names.length, kind: "write" })) } });
  const base = [node("c", "client"), node("app", "app_server", "generic", big), node("q", "queue", "generic", { consumers: 64 }), node("db", "database", "postgres")];
  const to = (type: string, extra: object[] = []) => graph([...base, node("x", type), ...extra], [["c", "app"], ["app", "db"], ["app", "q"], ["q", "x"]]);

  it.each(["database", "cache", "object_store", "search_index", "llm_call", "queue", "load_balancer"])("fails the operation when a queue feeds a %s itself, and says what to draw", (type) => {
    const g = to(type);
    const one = writes(["save"]);
    const [u, ...rest] = unservedOps(g, one);
    expect(rest).toEqual([]);
    expect(u).toMatchObject({ op: "save", stoppedAt: "q" });
    expect(u.reason).toMatch(/^a queue only holds messages; draw the worker that takes them and /);
    for (const r of [analyse(g, one), simulate(g, one, { maxRequests: 2000 })]) {
      expect(r.ops.save.errorRate).toBe(1);
      expect(r.invariants.find((i) => i.id === "err")!.pass).toBe(false);
      expect(r.warnings).toContain(`unserved: save stops at q: ${u.reason}`);
    }
  });
  it("says it in plain words", () => {
    expect(unservedOps(to("database"), writes(["save"]))[0].reason).toBe("a queue only holds messages; draw the worker that takes them and writes to the database");
    expect(unservedOps(to("llm_call"), writes(["save"]))[0].reason).toBe("a queue only holds messages; draw the worker that takes them and calls the LLM call");
  });
  it.each(["worker", "app_server"])("lets a %s take the messages", (type) => {
    expect(unservedOps(to(type), writes(["save"]))).toEqual([]);
  });
  it("fails an operation whose messages nothing takes, even when its own answer is served", () => {
    const g = graph(base, [["c", "app"], ["app", "db"], ["app", "q", { async: true }]]);
    expect(unservedOps(g, writes(["save"]))).toEqual([{ op: "save", stoppedAt: "q", reason: "nothing takes save messages off the queue; draw the worker that does" }]);
    expect(simulate(g, writes(["save"]), { maxRequests: 2000 }).ops.save.errorRate).toBe(1);
  });
  it("judges each operation on its own arrows", () => {
    const g = graph([...base, node("w", "worker")], [["c", "app"], ["app", "db"], ["app", "q"], ["q", "w", { ops: ["good"] }], ["q", "db", { ops: ["direct"] }]]);
    expect(unservedOps(g, writes(["good", "direct", "left"])).map((u) => [u.op, u.reason.split(";")[0]])).toEqual([["direct", "a queue only holds messages"], ["left", "nothing takes left messages off the queue"]]);
  });
  it("leaves out a queue the operation never reaches", () => {
    const g = graph(base, [["c", "app"], ["app", "db"], ["app", "q", { ops: ["other"] }], ["q", "db", { ops: ["other"] }]]);
    expect(unservedOps(g, writes(["save"]))).toEqual([]);
  });
});

// A queue replies before its messages are handled, and an async arrow is never waited for, so neither
// can hand a caller what it asked to read. A write is only accepted there, and that is enough for one.
describe("a read is served only by a box the caller waits for", () => {
  const one = (kind: "read" | "write", servedBy?: string[]) => TestCase.parse({ ...tc, load: { ...tc.load, operations: [{ name: "look", share: 1, kind, ...(servedBy && { servedBy }) }] } });
  const parts = [node("c", "client"), node("app", "app_server", "generic", big), node("q", "queue", "generic", { consumers: 64 }), node("w", "worker", "generic", big), node("db", "database", "postgres")];
  const behind = graph(parts, [["c", "app"], ["app", "q"], ["q", "w"], ["w", "db"]]);

  it("fails a read whose only store is behind a queue, and says what to draw", () => {
    expect(unservedOps(behind, one("read"))).toEqual([{ op: "look", stoppedAt: "q", reason: "a queue replies before anything is read, so look comes back empty; read from the database on an arrow the caller waits for" }]);
    for (const r of [analyse(behind, one("read")), simulate(behind, one("read"), { maxRequests: 2000 })]) {
      expect(r.ops.look.errorRate).toBe(1);
      expect(r.invariants.find((i) => i.id === "err")!.pass).toBe(false);
    }
  });
  it("accepts a write there", () => {
    expect(unservedOps(behind, one("write"))).toEqual([]);
  });
  it("fails a read sent on an async arrow", () => {
    const g = graph([parts[0], parts[1], parts[4]], [["c", "app"], ["app", "db", { async: true }]]);
    expect(unservedOps(g, one("read"))).toEqual([{ op: "look", stoppedAt: "app", reason: "nobody waits for an async arrow, so look comes back empty; read from the database on an arrow the caller waits for" }]);
    expect(unservedOps(g, one("write"))).toEqual([]);
  });
  it("serves a read that is answered on its own path and also queues something", () => {
    const g = graph(parts, [["c", "app"], ["app", "db"], ["app", "q", { async: true }], ["q", "w"], ["w", "db"]]);
    expect(unservedOps(g, one("read"))).toEqual([]);
  });
  it("serves a read from a cache filled in the background only if a miss can be answered too", () => {
    const cache = node("k", "cache", "redis", { hitRate: 0.9 });
    const filled = graph([...parts, cache], [["c", "app"], ["app", "k"], ["app", "q", { async: true }], ["q", "w"], ["w", "db"], ["w", "k"]]);
    expect(unservedOps(filled, one("read")).map((u) => u.op)).toEqual(["look"]);
    expect(unservedOps(filled, one("read", ["cache"]))).toEqual([]);
  });
});
