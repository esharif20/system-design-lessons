// The AI routes' HTTP behaviour: status codes, auth and the daily limit, with test dependencies.
import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { alice, makeDeps } from "@/src/review/__fixtures__/deps";
import { graph, scenarioHidden } from "@/src/review/__fixtures__/scenario";
import { estimateRoute, sessionRoute, submitRoute, type RouteCtx } from "@/src/review/routes";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const ID = "test-book.1.counter";
const post = (body: unknown) => new Request("http://test/api", { method: "POST", body: JSON.stringify(body) });

async function ctx(user = alice as typeof alice | null): Promise<RouteCtx> {
  const { deps } = await makeDeps();
  return { deps, getUser: async () => user, ownerGithubId: "9999", aiAccess: "signed_in" as const };
}

describe("POST /api/estimate", () => {
  it("is public and returns verdicts without band numbers", async () => {
    const res = await estimateRoute(post({ scenarioId: ID, values: { peak_rps: 10 } }), await ctx(null));
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ results: [{ id: "peak_rps", verdict: "too_low" }] });
    for (const b of scenarioHidden.estimateBands) expect(text).not.toContain(String(b.low));
  });

  it("answers a bad body with 400 and an unknown scenario with 404", async () => {
    const c = await ctx(null);
    expect((await estimateRoute(post({ values: 1 }), c)).status).toBe(400);
    expect((await estimateRoute(new Request("http://test", { method: "POST", body: "{" }), c)).status).toBe(400);
    expect((await estimateRoute(post({ scenarioId: "test-book.1.nope", values: {} }), c)).status).toBe(404);
  });
});

describe("POST /api/session", () => {
  it("needs a sign-in", async () => {
    const res = await sessionRoute(post({ scenarioId: ID }), await ctx(null));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "auth_required" });
  });

  it("refuses anyone but the owner while AI access is owner only", async () => {
    const c = { ...(await ctx()), aiAccess: "owner" as const };
    const res = await sessionRoute(post({ scenarioId: ID }), c);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: "owner_only" });
  });

  it("gives the 4th session in a day 429 daily_limit", async () => {
    const c = await ctx();
    for (let i = 0; i < 3; i++) expect((await sessionRoute(post({ scenarioId: ID }), c)).status).toBe(200);
    const res = await sessionRoute(post({ scenarioId: ID }), c);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "daily_limit" });
  });
});

describe("POST /api/submit", () => {
  it("accepts one attempt per session", async () => {
    const c = await ctx();
    const { sessionId } = await (await sessionRoute(post({ scenarioId: ID }), c)).json();
    const body = { sessionId, graph, notesMd: "notes", estimates: { peak_rps: 900 } };
    expect((await submitRoute(post(body), c)).status).toBe(200);
    expect((await submitRoute(post(body), c)).status).toBe(400);
    expect((await submitRoute(post({ ...body, graph: { version: 2 } }), c)).status).toBe(400);
  });
});
