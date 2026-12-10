import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { loadProblem } from "@/src/problems/load";
import { alice, makeDeps, textModel } from "@/src/review/__fixtures__/deps";
import { tutorExplainRoute, tutorHintRoute, tutorStartRoute, type TutorCtx } from "./routes";

beforeAll(warmTestDb, WARM_MS);

const P = "one-database-melts";
const start = loadProblem(P).start!;
const post = (body: unknown) => new Request("http://test/api/tutor", { method: "POST", body: JSON.stringify(body) });

async function ctx(user = alice as typeof alice | null, aiAccess: "owner" | "signed_in" = "signed_in"): Promise<TutorCtx> {
  const { deps } = await makeDeps();
  deps.models.reviewer = { model: textModel(JSON.stringify({ hintMd: "Look at the view check first." })), id: "claude-haiku-5-5" };
  return { deps: { ...deps, sessionsPerDay: 2 } as TutorCtx["deps"], getUser: async () => user, ownerGithubId: "9999", aiAccess };
}

describe("POST /api/tutor/start", () => {
  it("needs a sign-in, respects the owner-only switch and knows the problems", async () => {
    expect((await tutorStartRoute(post({ problemId: P }), await ctx(null))).status).toBe(401);
    expect(await (await tutorStartRoute(post({ problemId: P }), await ctx(alice, "owner"))).json()).toMatchObject({ error: "owner_only" });
    expect((await tutorStartRoute(post({ problemId: "nope" }), await ctx())).status).toBe(404);
    expect((await tutorStartRoute(post({}), await ctx())).status).toBe(400);
  });

  it("counts against the daily AI sessions", async () => {
    const c = await ctx();
    const deps = c.deps as TutorCtx["deps"] & { sessionsPerDay: number };
    const first = await (await tutorStartRoute(post({ problemId: P }), c)).json();
    expect(first.remainingToday).toBe(deps.sessionsPerDay - 1);
    await tutorStartRoute(post({ problemId: P }), c);
    const third = await tutorStartRoute(post({ problemId: P }), c);
    expect(third.status).toBe(429);
    expect(await third.json()).toMatchObject({ error: "daily_limit" });
  });
});

describe("POST /api/tutor and /api/tutor/explain", () => {
  it("returns the hint shape without the internal source", async () => {
    const c = await ctx();
    const { sessionId } = await (await tutorStartRoute(post({ problemId: P }), c)).json();
    const res = await tutorHintRoute(post({ sessionId, problemId: P, design: { graph: start } }), c);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["ceiling", "cites", "hintMd", "hintsLeft", "rung"]);
    expect((await tutorHintRoute(post({ sessionId, problemId: P, design: { graph: { version: 1, nodes: "x" } } }), c)).status).toBe(400);
  });

  it("checks the switch on every call, not only at the start", async () => {
    const c = await ctx();
    const { sessionId } = await (await tutorStartRoute(post({ problemId: P }), c)).json();
    const off = { ...c, aiAccess: "owner" as const };
    expect((await tutorHintRoute(post({ sessionId, problemId: P, design: { graph: start } }), off)).status).toBe(403);
    expect((await tutorExplainRoute(post({ sessionId, problemId: P, trigger: "solved", design: { graph: start }, text: "x" }), off)).status).toBe(403);
  });
});
