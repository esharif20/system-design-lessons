import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { createTestDb, insertUser, warmTestDb, WARM_MS } from "@/src/db/testing";
import { aiSession } from "@/src/db/schema";
import { gradeSession } from "./graderService";
import { barFor, settleChecks } from "./settle";
import type { DesignGraph } from "@/src/contracts";

beforeAll(warmTestDb, WARM_MS);

const ID = "slice.url-shortener.redirect-storm.mid";
const node = (id: string, type: string, profile: string) => ({ id, type, profile, params: {} });
const edge = (id: string, from: string, to: string) => ({ id, from, to, protocol: "http1_json", fanout: 1, order: 0, async: false });
const withCache = { version: 1, nodes: [node("client", "client", "browser"), node("api", "app_server", "go"), node("c", "cache", "redis"), node("db", "database", "postgres")], edges: [edge("e0", "client", "api"), edge("e1", "api", "c"), { ...edge("e2", "api", "db"), missOf: "e1", order: 1 }] } as unknown as DesignGraph;
const noCache = { version: 1, nodes: [node("client", "client", "browser"), node("api", "app_server", "go"), node("db", "database", "postgres")], edges: [edge("e0", "client", "api"), edge("e2", "api", "db")] } as unknown as DesignGraph;
const usage = { inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 3, text: 3, reasoning: undefined } };

describe("settleChecks (GH-105)", () => {
  const scenario = loadScenario(ID);
  const hidden = loadHidden(ID);
  it("marks the cache check from the graph", () => {
    expect(settleChecks(scenario, hidden, withCache)).toMatchObject([{ id: "r_cache", pass: true, component: "c" }]);
    expect(settleChecks(scenario, hidden, noCache)).toMatchObject([{ id: "r_cache", pass: false }]);
  });
  it("does not pass a cache the redirects never reach, or one with no database behind it (review GH-105)", () => {
    const g = (nodes: [string, string, string][], edges: [string, string, string, Record<string, unknown>?][]) =>
      ({ version: 1, nodes: [node("client", "client", "browser"), ...nodes.map(([i, ty, pr]) => node(i, ty, pr))], edges: edges.map(([i, f, to, x]) => ({ ...edge(i, f, to), ...x })) }) as unknown as DesignGraph;
    const off = g([["api", "app_server", "go"], ["w", "app_server", "go"], ["c", "cache", "redis"], ["db", "database", "postgres"]],
      [["e0", "client", "api"], ["e1", "api", "db"], ["e2", "api", "w", { ops: ["create"] }], ["e3", "w", "c"]]);
    const noDb = g([["api", "app_server", "go"], ["c", "cache", "redis"]], [["e0", "client", "api"], ["e1", "api", "c"]]);
    const aside = g([["api", "app_server", "go"], ["c", "cache", "redis"], ["db", "database", "postgres"]],
      [["e0", "client", "api"], ["e1", "api", "c"], ["e2", "api", "db", { missOf: "e1", order: 1 }]]);
    const below = g([["api", "app_server", "go"], ["c", "cache", "redis"], ["db", "database", "postgres"]],
      [["e0", "client", "api"], ["e1", "api", "c"], ["e2", "c", "db"]]);
    const pass = (x: DesignGraph) => settleChecks(scenario, hidden, x)[0].pass;
    expect([pass(off), pass(noDb), pass(aside), pass(below)]).toEqual([false, false, true, true]);
    const ref = scenario.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    expect(pass(ref)).toBe(true);
    expect(pass(scenario.referenceSolutions.find((r) => r.id === "every-read")!.graph)).toBe(false);
  });
  it("writes each bar as a statement that stands alone", () => {
    for (const r of hidden.rubric) for (const b of Object.values(r.bars ?? {})) expect(b).not.toMatch(/^As (mid|senior)\b/);
  });
  it("gives each bar for its own level only", () => {
    const item = hidden.rubric.find((r) => r.id === "r_cache")!;
    expect(barFor(item, "senior")).toBe(item.bars!.senior);
    expect(barFor(item)).toBe(item.bars!.mid);
    expect(barFor({ bars: { mid: "x" } }, "staff")).toBeUndefined();
  });
  it("every rubric item has all three bars, in our own words", () => {
    for (const r of hidden.rubric) expect(Object.keys(r.bars ?? {}).sort()).toEqual(["mid", "senior", "staff"]);
  });

  it("grades the settled check with no model call, and returns the learner's level bar only", async () => {
    const db = (await createTestDb()).db;
    await insertUser(db, "u1");
    let prompt = "";
    let calls = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async (o) => {
        calls++;
        prompt = JSON.stringify(o.prompt);
        const checks = hidden.rubric.filter((r) => r.id !== "r_cache").map((r) => ({ id: r.id, pass: true, critique: "ok" }));
        return { content: [{ type: "text", text: JSON.stringify({ checks }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    await db.insert(aiSession).values({ id: "s1", userId: "u1", scenarioId: ID, day: "2026-12-11", submittedAt: new Date(), graph: withCache, notesMd: "n", estimates: {} });
    const deps = {
      db, grader: { model, ledger: { db, mailer: { send: async () => {} } } }, loadScenario, loadHidden,
      codeGrade: async () => ({ estimates: [], invariantsPassed: 0, invariantsTotal: 0, factsAsked: 0, factsThatMatter: 0 }),
    };
    const res = await gradeSession(deps, { userId: "u1", owner: false }, "s1");
    const cache = res.rubric.find((r) => r.id === "r_cache")!;
    expect(calls).toBe(1);
    expect(prompt).not.toContain("r_cache");
    expect(cache).toMatchObject({ pass: true, by: "code", component: "c", bar: hidden.rubric[0].bars!.mid });
    expect(res.rubric.map((r) => r.id)).toEqual(hidden.rubric.map((r) => r.id));
    expect(JSON.stringify(res)).not.toContain(hidden.rubric[0].bars!.senior!);
    expect(JSON.stringify(res)).not.toContain(hidden.rubric[0].bars!.staff!);
  });
});

describe("settlers for the other slices (GH-112)", () => {
  // [slice, check, reference that passes, the box it names, references that fail]
  const CASES: [string, string, string, string, string[]][] = [
    ["ride-hailing.stadium-requests", "r_queue", "full-design", "queue", ["synchronous", "shed"]],
    ["notifications.sale-email", "r_queue", "full-design", "queue", ["inline", "sharded"]],
    ["video-streaming.play-position", "r_async", "cache-and-log", "queue", ["one-database", "sharded-database"]],
    ["video-streaming.play-position", "r_resume", "cache-and-log", "cache", ["one-database", "sharded-database"]],
    ["ticketing.event-page", "r_room", "full-design", "rate_limiter", ["replicas", "cached"]],
    ["ticketing.event-page", "r_edge", "full-design", "cache", ["replicas"]],
    ["rate-limiter.runaway-client", "r_limit", "full-design", "rate_limiter", ["no-limit", "scale-out"]],
    ["search-autocomplete.prefix-surge", "r_edge", "full-design", "cdn", ["every-keystroke", "redis-in-front"]],
    ["metrics-monitoring.flush-burst", "r_store", "write-store", "database", ["postgres", "queued"]],
    ["unique-id-generator.order-ids", "r_local", "snowflake", "app_server", ["sequence", "sharded-sequence"]],
    ["ai-assistant.model-bill", "r_route", "full-design", "llm_call", ["one-model", "answer-cache"]],
  ];
  const open = (slice: string, v = "") => {
    const id = `slice.${slice}.mid${v}`;
    const scenario = loadScenario(id);
    const hidden = loadHidden(id);
    return {
      graph: (ref: string) => scenario.referenceSolutions.find((r) => r.id === ref)!.graph,
      verdict: (g: DesignGraph, check: string) => settleChecks(scenario, hidden, g).find((x) => x.id === check),
    };
  };
  it.each(CASES)("%s: %s passes %s and fails the naive designs", (slice, check, good, type, bad) => {
    for (const v of ["", "@2", "@3"]) {
      const s = open(slice, v);
      const pass = s.verdict(s.graph(good), check);
      expect(pass).toMatchObject({ pass: true });
      expect(s.graph(good).nodes.find((n) => n.id === pass!.component)?.type).toBe(type);
      for (const b of bad) expect(s.verdict(s.graph(b), check), b).toMatchObject({ pass: false });
    }
  });

  const edit = (g: DesignGraph, id: string, change: Record<string, unknown>) => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, ...change } : n)) }) as DesignGraph;
  it("leaves a limiter that refuses nothing to the grader", () => {
    const s = open("ticketing.event-page");
    expect(s.verdict(edit(s.graph("full-design"), "room", { params: { rps: 1_000_000 } }), "r_room")).toBeUndefined();
  });
  it("fails a limiter with a way round it", () => {
    const s = open("rate-limiter.runaway-client");
    const g = s.graph("full-design");
    const around = { ...g, edges: [...g.edges, { ...g.edges.find((e) => e.from === "lb")!, id: "around", to: "gateway" }] };
    expect(s.verdict(around, "r_limit")).toMatchObject({ pass: false });
  });
  it("fails a save that goes to the queue and waits for the store as well", () => {
    const s = open("video-streaming.play-position");
    const g = s.graph("cache-and-log");
    const both = { ...g, edges: [...g.edges, { ...g.edges.find((e) => e.id === "e_save_q")!, id: "direct", to: "db" }] };
    expect(s.verdict(both, "r_async")).toMatchObject({ pass: false, component: "db" });
  });
  it("leaves an unnamed store, and an async arrow with no queue, to the grader", () => {
    const m = open("metrics-monitoring.flush-burst");
    expect(m.verdict(edit(m.graph("write-store"), "db", { profile: "generic" }), "r_store")).toBeUndefined();
    const n = open("notifications.sale-email");
    const g = n.graph("inline");
    const loose = { ...g, edges: g.edges.map((e) => (g.nodes.find((x) => x.id === e.to)!.type === "database" ? { ...e, async: true } : e)) };
    expect(n.verdict(loose, "r_queue")).toBeUndefined();
  });
  it("fails sending that never meets a customer's choices, and leaves the rest to the grader", () => {
    for (const v of ["", "@2", "@3"]) {
      const s = open("notifications.sale-email", v);
      const g = s.graph("full-design");
      const off = (d: DesignGraph, id: string) => ({ ...d, nodes: d.nodes.filter((n) => n.id !== id), edges: d.edges.filter((e) => e.from !== id && e.to !== id) });
      expect(s.verdict(g, "r_settings")).toBeUndefined(); // the list is there; what it is for is in the words
      expect(s.verdict(off(g, "optouts"), "r_settings")).toBeUndefined(); // the other list might hold them
      expect(s.verdict(off(off(g, "optouts"), "seen"), "r_settings")).toMatchObject({ pass: false, component: "log" });
    }
  });
  it("does not pass a hard question sent to the small model", () => {
    const s = open("ai-assistant.model-bill");
    const g = s.graph("full-design");
    const swapped = { ...g, edges: g.edges.map((e) => (e.to === "small" || e.to === "big" ? { ...e, ops: e.ops!.map((o) => (o === "simple" ? "hard" : "simple")) } : e)) };
    expect(s.verdict(swapped, "r_route")).toBeUndefined();
  });
});
