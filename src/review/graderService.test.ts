import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApiFailure } from "@/src/auth/errors";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import type { Db } from "@/src/db";
import { aiSession, ledger } from "@/src/db/schema";
import { createTestDb, insertUser, warmTestDb, WARM_MS } from "@/src/db/testing";
import { gradeSession, type CodeGrade, type GradeServiceDeps } from "./graderService";
import { codeGrade as realCodeGrade } from "./codeGrade";
import { engine as simEngine } from "@/src/sim";
import { hidden as modelHidden, modelOf, scenario as modelScenario } from "./__fixtures__/modelScenario";
import { DataModel } from "@/src/contracts";
import { boardToModel } from "@/src/scenario/board";
import { modelToElements } from "@/src/whiteboard/palette";
import { submit } from "./submit";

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

  it("labels each result with its rubric item's signal, which the grader prompt never sees (GH-87)", async () => {
    await insertSession();
    const res = await gradeSession(deps, who, "s1");
    expect(res.rubric.map((r) => r.signal)).toEqual(loadHidden(ID).rubric.map((r) => r.signal));
    expect(res.rubric.every((r) => r.signal)).toBe(true);
    for (const s of ["ties_to_requirements", "compares_options", "failure_thinking"]) expect(prompts[0]).not.toContain(s);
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

describe("gradeSession, data-model scenario (ADR 0009)", () => {
  it("counts the stored model, sends the AI requirements with the rubric and the model, and splits the answers", async () => {
    const seen: string[] = [];
    const model = new MockLanguageModelV4({
      doGenerate: async (opts) => {
        const p = JSON.stringify(opts.prompt);
        seen.push(p);
        const ids = [...p.matchAll(/- id: ([\w:-]+)/g)].map((m) => m[1]);
        const checks = ids.map((id) => ({ id, pass: true, critique: `Met ${id}.` }));
        return { content: [{ type: "text", text: JSON.stringify({ checks }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    const d: GradeServiceDeps = {
      ...deps,
      grader: { ...deps.grader, model },
      loadScenario: () => modelScenario,
      loadHidden: () => modelHidden,
      codeGrade: async ({ session, scenario, hidden }) => realCodeGrade(simEngine, scenario, hidden, session),
    };
    await insertSession({ scenarioId: modelScenario.id, estimates: {}, dataModel: modelOf("copied") });
    const res = await gradeSession(d, who, "s1");
    expect(seen[0]).toContain("requirement:company-page");
    expect(seen[0]).toContain("<data_model>");
    expect(res.rubric.map((r) => r.id)).toEqual(["locality"]);
    expect(res.code.invariantsTotal).toBe(0);
    expect(res.code.model?.requirements.map((r) => [r.id, r.by, r.pass])).toEqual([["one-trip", "code", true], ["company-page", "ai", true], ["cheap-rename", "code", false]]);
    expect(res.code.model?.counts.find((c) => c.op === "rename-org")?.copiesUpdated).toBe(16);
  });

  it("grades a model drawn on the board and submitted, end to end (GH-42b)", async () => {
    // The board a learner would leave: the design, its database marked document, cards with choices.
    const ref = modelScenario.referenceSolutions[0];
    const drawn = boardToModel(modelToElements(ref.graph, DataModel.parse(modelOf("copied"))) as never, modelScenario.domain!);
    expect(drawn.warnings).toEqual([]);
    const model = new MockLanguageModelV4({
      doGenerate: async (opts) => {
        const ids = [...JSON.stringify(opts.prompt).matchAll(/- id: ([\w:-]+)/g)].map((m) => m[1]);
        return { content: [{ type: "text", text: JSON.stringify({ checks: ids.map((id) => ({ id, pass: false, critique: "No." })) }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    const d: GradeServiceDeps = { ...deps, grader: { ...deps.grader, model }, loadScenario: () => modelScenario, loadHidden: () => modelHidden, codeGrade: async ({ session, scenario, hidden }) => realCodeGrade(simEngine, scenario, hidden, session) };
    await insertSession({ scenarioId: modelScenario.id, submittedAt: null, graph: null });
    await submit(db, "u1", { sessionId: "s1", graph: ref.graph, notesMd: "", componentNotes: {}, estimates: {}, dataModel: drawn.model! });
    const res = await gradeSession(d, who, "s1");
    expect(res.code.model?.gaps).toEqual([]);
    expect(res.code.model?.requirements.map((r) => [r.id, r.by, r.pass])).toEqual([["one-trip", "code", true], ["company-page", "ai", false], ["cheap-rename", "code", false]]);
  });
});

