// GH-87: the hidden-data routes give facts' topics and assumptions, and filled questions; never an
// answer, a fact's text or a follow-up's answer guide.
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { aiSession } from "@/src/db/schema";
import { alice, makeDeps } from "@/src/review/__fixtures__/deps";
import { graph, scenarioHidden } from "@/src/review/__fixtures__/scenario";
import { followUpsRoute, missedRoute } from "@/src/review/followUps";
import type { RouteCtx } from "@/src/review/routes";
import { startSession } from "@/src/review/sessions";

beforeAll(warmTestDb, WARM_MS);

const ID = "test-book.1.counter";
const post = (body: unknown) => new Request("http://test/api", { method: "POST", body: JSON.stringify(body) });

async function setup(user = alice as typeof alice | null, { clarified = true } = {}) {
  const { deps } = await makeDeps();
  const ctx: RouteCtx = { deps, getUser: async () => user, ownerGithubId: "9999", aiAccess: "signed_in" };
  const { sessionId } = await startSession(deps, alice, false, ID);
  // Follow-ups belong to Reason, after Clarify; showing the missed list is what ends Clarify.
  if (clarified) await missedRoute(post({ sessionId }), ctx);
  return { deps, ctx, sessionId };
}

// GH-87 review #1/#2: nothing that names a fact that matters leaves the server while Clarify is open.
describe("Clarify must be over", () => {
  it("refuses follow-ups with 409 until the missed list has ended Clarify", async () => {
    const { ctx, sessionId } = await setup(alice, { clarified: false });
    const early = await followUpsRoute(post({ sessionId }), ctx);
    expect(early.status).toBe(409);
    expect(await early.text()).not.toMatch(/why/i);
    expect((await missedRoute(post({ sessionId }), ctx)).status).toBe(200);
    expect((await followUpsRoute(post({ sessionId }), ctx)).status).toBe(200);
  });
  it("records when Clarify ended, once", async () => {
    const { deps, ctx, sessionId } = await setup(alice, { clarified: false });
    const at = async () => (await deps.db.select({ t: aiSession.clarifyDoneAt }).from(aiSession).where(sql`${aiSession.id} = ${sessionId}`))[0].t;
    expect(await at()).toBeNull();
    await missedRoute(post({ sessionId }), ctx);
    const first = await at();
    expect(first).toBeInstanceOf(Date);
    await missedRoute(post({ sessionId }), ctx);
    expect(await at()).toEqual(first);
  });
});

describe("POST /api/clarify/missed", () => {
  it("lists the facts that matter not yet asked, by tag with an assumption, and no answers", async () => {
    const { deps, ctx, sessionId } = await setup();
    await deps.db.update(aiSession).set({ factsAsked: ["traffic"] }).where(sql`${aiSession.id} = ${sessionId}`);
    const res = await missedRoute(post({ sessionId }), ctx);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ missed: [{ id: "retention", topic: "how long to keep data", tag: "constraint", assume: "Assume daily totals are kept for a year." }] });
    for (const f of scenarioHidden.facts) expect(text).not.toContain(f.answer);
  });

  it("needs a sign-in, a good body and the caller's own session", async () => {
    const { ctx, sessionId } = await setup();
    expect((await missedRoute(post({ sessionId }), { ...ctx, getUser: async () => null })).status).toBe(401);
    expect((await missedRoute(post({}), ctx)).status).toBe(400);
    expect((await missedRoute(new Request("http://test", { method: "POST", body: "{" }), ctx)).status).toBe(400);
    const bob = { ...alice, id: "bob", githubId: "1002" };
    expect((await missedRoute(post({ sessionId }), { ...ctx, getUser: async () => bob })).status).toBe(404);
  });
});

describe("POST /api/followups", () => {
  it("fills questions with this attempt's run, never the answer guide", async () => {
    const { ctx, sessionId } = await setup();
    const res = await followUpsRoute(post({ sessionId, graph }), ctx);
    expect(res.status).toBe(200);
    const text = await res.text();
    const { questions } = JSON.parse(text) as { questions: { id: string; text: string; level: string }[] };
    expect(questions.map((q) => q.id)).toEqual(["busy", "why"]);
    expect(questions[0].text).toMatch(/reached \d+% in “/);
    expect(text).not.toContain("GOOD-SECRET");
  });

  it("asks the fallbacks with no design, and refuses a bad body", async () => {
    const { ctx, sessionId } = await setup();
    const { questions } = (await (await followUpsRoute(post({ sessionId }), ctx)).json()) as { questions: { id: string }[] };
    expect(questions.map((q) => q.id)).toEqual(["why"]);
    expect((await followUpsRoute(post({ sessionId, graph: { nodes: 1 } }), ctx)).status).toBe(400);
    expect((await followUpsRoute(post({ sessionId }), { ...ctx, getUser: async () => null })).status).toBe(401);
  });
});

describe("POST /api/followups, unfinished design", () => {
  it("still asks from the design's shape when the design cannot run", async () => {
    const { ctx, sessionId } = await setup();
    const lone = { version: 1, nodes: [{ id: "q", type: "queue", profile: "generic", params: {} }], edges: [] };
    const res = await followUpsRoute(post({ sessionId, graph: lone }), ctx);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { questions: { id: string }[] }).questions.map((q) => q.id)).toContain("queue");
  });
});

// GH-87/89 review #5: a follow-up call runs the simulator on the server, so the graph is capped and
// each run counts against the session's review turns.
describe("POST /api/followups, limits", () => {
  const node = (i: number) => ({ id: `n${i}`, type: "app_server", profile: "generic", params: {} });
  it("refuses a graph larger than any board can draw", async () => {
    const { ctx, sessionId } = await setup();
    const big = { version: 1, nodes: Array.from({ length: 61 }, (_, i) => node(i)), edges: [] };
    expect((await followUpsRoute(post({ sessionId, graph: big }), ctx)).status).toBe(400);
    const wide = { ...graph, edges: graph.edges.map((e: object) => ({ ...e, fanout: 101 })) };
    expect((await followUpsRoute(post({ sessionId, graph: wide }), ctx)).status).toBe(400);
  });
  it("counts each run against the session's review turns and stops at the limit", async () => {
    const { deps, ctx, sessionId } = await setup();
    expect((await followUpsRoute(post({ sessionId, graph }), ctx)).status).toBe(200);
    const [row] = await deps.db.select({ t: aiSession.reviewTurns }).from(aiSession).where(sql`${aiSession.id} = ${sessionId}`);
    expect(row.t).toBe(1);
    await deps.db.update(aiSession).set({ reviewTurns: 25 }).where(sql`${aiSession.id} = ${sessionId}`);
    expect((await followUpsRoute(post({ sessionId, graph }), ctx)).status).toBe(429);
    // Without a design to run, nothing is simulated and nothing is counted.
    expect((await followUpsRoute(post({ sessionId }), ctx)).status).toBe(200);
  });
});
