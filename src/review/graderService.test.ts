import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApiFailure } from "@/src/auth/errors";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import type { Db } from "@/src/db";
import { aiSession, ledger } from "@/src/db/schema";
import { createTestDb, insertUser, warmTestDb, WARM_MS } from "@/src/db/testing";
import { gradeSession, type CodeGrade, type GradeServiceDeps } from "./graderService";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const ID = "ddia-1e.1.home-timeline";
const usage = { inputTokens: { total: 900, noCache: 900, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 300, text: 300, reasoning: undefined } };
const code = { estimates: [{ id: "peak_read_rps", pass: true }], invariantsPassed: 3, invariantsTotal: 4, factsAsked: 2, factsThatMatter: 6 };

let db: Db;
let deps: GradeServiceDeps;
let modelCalls: number;
let prompts: string[];
let codeGrade: CodeGrade;

beforeEach(async () => {
  // Set up a local database and publish it only when ready: a hook that timed out under load keeps
  // running, and must not write into the next test's database through the shared variable.
  const fresh = (await createTestDb()).db;
  await insertUser(fresh, "u1");
  await insertUser(fresh, "u2");
  db = fresh;
  modelCalls = 0;
  prompts = [];
  codeGrade = async () => code;
  const rubricIds = loadHidden(ID).rubric.map((r) => r.id);
  const model = new MockLanguageModelV4({
    doGenerate: async (opts) => {
      modelCalls++;
      prompts.push(JSON.stringify(opts.prompt));
      const checks = rubricIds.map((id, i) => ({ id, pass: i % 2 === 0, critique: `Because of ${id}.` }));
      return { content: [{ type: "text", text: JSON.stringify({ checks }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
    },
  });
  deps = {
    db,
    grader: { model, ledger: { db, mailer: { send: async () => {} } } },
    loadScenario,
    loadHidden,
    codeGrade: (a) => codeGrade(a),
  };
});

const insertSession = (over: Partial<typeof aiSession.$inferInsert> = {}) =>
  db.insert(aiSession).values({
    id: "s1", userId: "u1", scenarioId: ID, day: "2026-12-09",
    submittedAt: new Date(), graph: { version: 1, nodes: [], edges: [] }, notesMd: "notes", estimates: { peak_read_rps: 7000 },
    ...over,
  });
const who = { userId: "u1", owner: false };
const codeOf = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof ApiFailure ? e.code : String(e)));

describe("gradeSession", () => {
  it("returns the code grade, a rubric result per check, and validated: false", async () => {
    await insertSession();
    const res = await gradeSession(deps, who, "s1");
    expect(res.validated).toBe(false);
    expect(res.code).toEqual(code);
    expect(res.rubric.map((r) => r.id)).toEqual(loadHidden(ID).rubric.map((r) => r.id));
    expect(res.rubric[0]).toMatchObject({ pass: true, critique: expect.any(String) });
    expect((await db.select().from(ledger))[0].purpose).toBe("grade");
  });

  it("passes the stored component notes to the grader", async () => {
    const graph = { version: 1, nodes: [{ id: "tl-cache", type: "cache", profile: "redis", params: {} }], edges: [] };
    await insertSession({ graph, componentNotes: { "tl-cache": "Keeps each home timeline ready." } });
    await gradeSession(deps, who, "s1");
    expect(prompts[0]).toContain("tl-cache (cache): Keeps each home timeline ready.");
  });

  it("does not leak rubric text or bands in the response", async () => {
    await insertSession();
    const body = JSON.stringify(await gradeSession(deps, who, "s1"));
    for (const r of loadHidden(ID).rubric) expect(body).not.toContain(r.guide);
  });

  it("refuses an unsubmitted session without a model call", async () => {
    await insertSession({ submittedAt: null, graph: null });
    expect(await codeOf(gradeSession(deps, who, "s1"))).toBe("bad_request");
    expect(modelCalls).toBe(0);
  });

  it("treats another person's session, and an unknown one, as not found", async () => {
    await insertSession();
    expect(await codeOf(gradeSession(deps, { userId: "u2", owner: false }, "s1"))).toBe("not_found");
    expect(await codeOf(gradeSession(deps, who, "nope"))).toBe("not_found");
    expect(modelCalls).toBe(0);
  });

  it("does not call the model when code grading fails", async () => {
    await insertSession();
    codeGrade = async () => {
      throw new ApiFailure("upstream_error", "sim failed");
    };
    expect(await codeOf(gradeSession(deps, who, "s1"))).toBe("upstream_error");
    expect(modelCalls).toBe(0);
  });
});
