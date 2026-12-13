// GH-119: the work sets the hit rates and the named profiles' service times, whatever the box says.
import { describe, expect, it, vi } from "vitest";
import type { DesignGraph, GraphEdge, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { listSlices } from "@/src/content/slices";
import { loadProblems } from "@/src/problems/load";
import { simulate } from "@/src/sim/des";
import { editableFields } from "./board";
import { lruHitRate } from "@/src/labs/che";
import { hitCeiling, hitLine, hitsOf, withWork } from "./work";

vi.mock("server-only", () => ({}));

const passes = (g: DesignGraph, cases: readonly TestCase[]) => cases.every((tc) => simulate(g, tc, { maxRequests: 5000 }).invariants.every((i) => i.pass));
const tune = (g: DesignGraph, type: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.type === type ? { ...n, params: { ...n.params, ...params } } : n)) });
const ref = (s: ReturnType<typeof loadScenario>, id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const ctx = (s: ReturnType<typeof loadScenario>) => ({ work: s.work, cases: s.testCases });
const rates = (g: DesignGraph, c: Parameters<typeof hitsOf>[1]) => Object.fromEntries([...hitsOf(g, c)].map(([id, h]) => [id, h.rate]));

const search = loadScenario("slice.search-autocomplete.prefix-surge.mid");
const url = loadScenario("slice.url-shortener.redirect-storm.mid");

describe("a typed hit rate", () => {
  it("does not carry Redis in front past the pass mark on search", () => {
    const typed = tune(ref(search, "redis-in-front"), "cache", { hitRate: 0.99 });
    // The check the rate would buy: this design loses searches either way when their counts go down.
    const speed = search.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.id === "suggest_p99") }));
    expect(passes(typed, speed)).toBe(true); // the leak: it is the run that has to be stopped
    const runs = withWork(typed, ctx(search));
    expect(passes(runs, speed)).toBe(false);
    expect(runs.nodes.find((n) => n.id === "cache")!.params.hitRate).toBe(0.9);
  });
  it("leaves the URL shortener's reference passing", () => {
    const runs = withWork(tune(ref(url, "full-design"), "cache", { hitRate: 0.2 }), ctx(url));
    expect(passes(runs, url.testCases)).toBe(true);
    expect(hitLine(hitsOf(runs, ctx(url)).get("cache")!)).toBe("A few hot links take most clicks: about 90% of reads hit.");
  });
});

describe("caches in line", () => {
  const edge = (id: string, from: string, to: string, over: Partial<GraphEdge> = {}): GraphEdge => ({ id, from, to, protocol: "http1_json", fanout: 1, order: 0, async: false, ...over });
  const box = (id: string, type: "client" | "cdn" | "cache" | "app_server" | "database", profile = "generic") => ({ id, type, profile, params: {} });
  const board = (nodes: ReturnType<typeof box>[], edges: GraphEdge[]): DesignGraph => ({ version: 1, nodes, edges });
  const client = box("client", "client", "browser");

  it("gives a second cache only what the first one missed, read through or cache-aside", () => {
    const through = board([client, box("a", "cache"), box("b", "cache")], [edge("1", "client", "a"), edge("2", "a", "b")]);
    expect(rates(through, ctx(url))).toEqual({ a: 0.9, b: 0.1 });
    const aside = board([client, box("app", "app_server"), box("a", "cache"), box("b", "cache"), box("db", "database")], [edge("0", "client", "app"), edge("1", "app", "a"), edge("2", "app", "b", { order: 1, missOf: "1" }), edge("3", "app", "db", { order: 2, missOf: "2" })]);
    expect(rates(aside, ctx(url))).toEqual({ a: 0.9, b: 0.1 });
  });
  it("lets a cache behind an edge earn its own rate only where the problem says so", () => {
    const g = board([client, box("e", "cdn"), box("a", "cache"), box("b", "cache")], [edge("1", "client", "e"), edge("2", "e", "a"), edge("3", "a", "b")]);
    expect(rates(g, ctx(search))).toEqual({ e: 0.9, a: 0.9, b: 0.1 });
    expect(rates(g, ctx(url))).toEqual({ e: 0.9, a: 0.1, b: 0.1 });
  });
  it("counts a cache reached two ways at the worse rate, ends on a loop, and skips one no read reaches", () => {
    const g = board([client, box("a", "cache"), box("b", "cache"), box("c", "cache")], [edge("1", "client", "a"), edge("2", "a", "b"), edge("3", "client", "b"), edge("4", "b", "a"), edge("5", "client", "c", { ops: ["create"] })]);
    expect(rates(g, ctx(url))).toEqual({ a: 0.1, b: 0.1 });
  });
  it("a bigger cache earns more, and never more than its size can hold", () => {
    const traffic = { keyspace: 10_000, skew: 1 };
    const at = (params: Record<string, number>) => rates(tune(board([client, box("a", "cache")], [edge("1", "client", "a")]), "cache", params), { ...ctx(url), traffic }).a;
    expect(at({ capacityKeys: 100, hitRate: 0.99 })).toBeCloseTo(hitCeiling(traffic, 100), 3);
    expect(at({ capacityKeys: 100, hitRate: 0.99 })).toBeLessThan(at({ capacityKeys: 1000, hitRate: 0.99 }));
    expect(at({ capacityKeys: 1000, hitRate: 0.61 })).toBe(0.61); // a lab run's own figure
    // Sized but not measured: what LRU answers at that size, never above the stated rate.
    expect(at({ capacityKeys: 1000 })).toBeCloseTo(lruHitRate(traffic, 1000), 3);
    expect(at({ capacityKeys: 1000 })).toBeLessThan(hitCeiling(traffic, 1000) - 0.04);
    expect(at({ capacityKeys: 9000 })).toBe(0.9);
    expect(at({ hitRate: 0.99 })).toBe(0.9); // no size, so nothing to have measured
  });
});

describe("service time", () => {
  it("is typed on a generic box only", () => {
    const keys = (type: "cache" | "app_server" | "database", profile: string) => editableFields({ type, profile }).map((f) => f.key);
    expect(keys("app_server", "generic")).toContain("serviceMs");
    expect(keys("app_server", "go")).not.toContain("serviceMs");
    expect(keys("cache", "generic")).not.toContain("hitRate");
  });
  it("comes from the work, the start design or the profile", () => {
    const typed = tune(tune(ref(url, "full-design"), "app_server", { serviceMs: 0.01 }), "database", { serviceMs: 0.01 });
    const g = withWork(typed, ctx(url));
    expect(g.nodes.find((n) => n.type === "app_server")!.params.serviceMs).toBe(0.5);
    expect(g.nodes.find((n) => n.type === "database")!.params.serviceMs).toBeUndefined();
    const generic = { ...typed, nodes: typed.nodes.map((n) => (n.type === "database" ? { ...n, profile: "generic" } : n)) };
    expect(withWork(generic, ctx(url)).nodes.find((n) => n.type === "database")!.params.serviceMs).toBe(0.01);
  });
});

// Every design we wrote runs the same on the stated work as it did on its own numbers.
describe("what the content states", () => {
  // These two type the time to the first word on a named model, to stand for streaming, which the run
  // has no setting for. They run as written; a board gets there with a smaller model or a shorter answer.
  const STREAMED = ["stream-and-shrink", "faster-model"];
  const scenarios = [...listSlices(), loadScenario("ddia-1e.1.home-timeline"), loadScenario("ddia-1e.1.llm-latency-budget")];
  it.each(scenarios.map((s) => [s.id, s] as const))("%s: states each read, and each reference still passes or fails", (_id, s) => {
    const reads = new Set(s.testCases.flatMap((tc) => tc.load.operations.filter((o) => o.kind === "read").map((o) => o.name)));
    expect(Object.keys(s.work!.hits).sort()).toEqual([...reads].sort());
    for (const h of Object.values(s.work!.hits)) expect(h.cdn !== undefined).toBe(s.palette.includes("cdn"));
    for (const r of s.referenceSolutions) if (!STREAMED.includes(r.id)) expect(passes(withWork(r.graph, ctx(s)), s.testCases), r.id).toBe(passes(r.graph, s.testCases));
  }, 120_000);

  const problems = loadProblems().filter((p) => p.grading === "sim");
  it.each(problems.map((p) => [p.id, p] as const))("%s: each design still passes or fails", (_id, p) => {
    if (p.palette.includes("cache")) expect(p.work?.hits).toBeTruthy();
    for (const d of [...p.approaches, ...p.wrong]) if (!STREAMED.includes(d.id)) expect(passes(withWork(d.graph!, { work: p.work, cases: p.testCases, start: p.start }), p.testCases), d.id).toBe(passes(d.graph!, p.testCases));
  }, 120_000);
  it("the latency budget is still met on a board, by a shorter answer", () => {
    const s = loadScenario("ddia-1e.1.llm-latency-budget");
    const g = ref(s, "stream-and-shrink");
    const short: DesignGraph = { ...g, nodes: g.nodes.map((n) => (n.id === "draft" ? { ...n, params: { ...n.params, outputTokens: 60 } } : n)) };
    expect(passes(withWork(short, ctx(s)), s.testCases)).toBe(true);
  });
  it("the slow model drill is still solved by a smaller model", () => {
    const p = problems.find((x) => x.id === "slow-model-call")!;
    const small: DesignGraph = { ...p.start!, nodes: p.start!.nodes.map((n) => (n.id === "draft" ? { ...n, profile: "gemini_flash_lite" } : n)) };
    expect(passes(withWork(p.start!, { work: p.work, cases: p.testCases, start: p.start }), p.testCases)).toBe(false);
    expect(passes(withWork(small, { work: p.work, cases: p.testCases, start: p.start }), p.testCases)).toBe(true);
  });
});
