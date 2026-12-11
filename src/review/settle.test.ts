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
const withCache = { version: 1, nodes: [node("api", "app_server", "go"), node("c", "cache", "redis"), node("db", "database", "postgres")], edges: [edge("e1", "api", "c"), edge("e2", "api", "db")] } as unknown as DesignGraph;
const noCache = { version: 1, nodes: [node("api", "app_server", "go"), node("db", "database", "postgres")], edges: [edge("e2", "api", "db")] } as unknown as DesignGraph;
const usage = { inputTokens: { total: 9, noCache: 9, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 3, text: 3, reasoning: undefined } };

describe("settleChecks (GH-105)", () => {
  const scenario = loadScenario(ID);
  const hidden = loadHidden(ID);
  it("marks the cache check from the graph", () => {
    expect(settleChecks(scenario, hidden, withCache)).toMatchObject([{ id: "r_cache", pass: true, component: "c" }]);
    expect(settleChecks(scenario, hidden, noCache)).toMatchObject([{ id: "r_cache", pass: false }]);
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
