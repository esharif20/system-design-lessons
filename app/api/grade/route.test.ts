// POST /api/grade end to end with test deps: session -> submit -> grade, real code grading on the
// real simulator, mock grader model.
import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { alice, bob, makeDeps, textModel } from "@/src/review/__fixtures__/deps";
import { graph, scenarioHidden } from "@/src/review/__fixtures__/scenario";
import { gradeRoute } from "@/src/review/graderRoute";
import { sessionRoute, submitRoute, type RouteCtx } from "@/src/review/routes";
import { ledger } from "@/src/db/schema";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const ID = "test-book.1.counter";
const post = (body: unknown) => new Request("http://test/api", { method: "POST", body: JSON.stringify(body) });
const verdicts = JSON.stringify({ checks: scenarioHidden.rubric.map((r, i) => ({ id: r.id, pass: i === 0, critique: `Critique of ${r.id}.` })) });

async function setup(user: typeof alice | null = alice, grader = textModel(verdicts)) {
  const { deps } = await makeDeps({ models: { reviewer: { model: textModel("{}"), id: "claude-haiku-5-5" }, grader: { model: grader, id: "gemini-3.1-flash-lite" } } });
  const ctx: RouteCtx = { deps, getUser: async () => user, ownerGithubId: "9999", aiAccess: "signed_in" };
  return ctx;
}
async function submitted(ctx: RouteCtx) {
  const { sessionId } = await (await sessionRoute(post({ scenarioId: ID }), ctx)).json();
  await submitRoute(post({ sessionId, graph, notesMd: "notes", estimates: { peak_rps: 1000, storage_gb: 5 } }), ctx);
  return sessionId as string;
}

describe("POST /api/grade", () => {
  it("is auth_required without a session", async () => {
    const res = await gradeRoute(post({ sessionId: "s" }), await setup(null));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "auth_required" });
  });

  it("is a bad request for a bad body", async () => {
    expect((await gradeRoute(post({}), await setup())).status).toBe(400);
  });

  it("returns the real code grade, the rubric verdicts and validated: false", async () => {
    const ctx = await setup();
    const body = await (await gradeRoute(post({ sessionId: await submitted(ctx) }), ctx)).json();
    expect(body.validated).toBe(false);
    expect(body.code.estimates).toEqual([{ id: "peak_rps", pass: true }, { id: "storage_gb", pass: true }]);
    expect(body.code.factsThatMatter).toBe(2);
    expect(body.rubric.map((r: { id: string; pass: boolean }) => [r.id, r.pass])).toEqual([["bottleneck", true], ["tradeoff", false]]);
    expect(await ctx.deps.db.select().from(ledger)).toHaveLength(1);
  });

  it("does not grade before submit, or someone else's session", async () => {
    const ctx = await setup();
    const { sessionId } = await (await sessionRoute(post({ scenarioId: ID }), ctx)).json();
    expect((await gradeRoute(post({ sessionId }), ctx)).status).toBe(400);
    const id = await submitted(ctx);
    expect((await gradeRoute(post({ sessionId: id }), { ...ctx, getUser: async () => bob })).status).toBe(404);
  });

  it("answers 502 upstream_error when the grader returns rubbish", async () => {
    const ctx = await setup(alice, textModel("not json"));
    const res = await gradeRoute(post({ sessionId: await submitted(ctx) }), ctx);
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ error: "upstream_error" });
  });
});
