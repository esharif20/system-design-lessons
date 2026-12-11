// /api/labels: who may call it, what reaches the model, the output schema and the caps.
import { MockLanguageModelV4 } from "ai/test";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { ledger } from "@/src/db/schema";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { alice, makeDeps, usage } from "@/src/review/__fixtures__/deps";
import { labelsRoute, type LabelCtx } from "./routes";

beforeAll(warmTestDb, WARM_MS);

const post = (body: unknown) => new Request("http://test/api/labels", { method: "POST", body: JSON.stringify(body) });
const items = [
  { label: "Queue-it", near: ["client", "load_balancer"] },
  { label: "Hot keys", near: ["app_server"] },
];
const good = { answers: [{ label: "Queue-it", type: "rate_limiter", reason: "A waiting room that admits users at a fixed rate." }, { label: "Hot keys", type: "note", reason: "Names a problem, not a component." }] };

// A model that records each prompt it is sent and answers with `reply`.
function recording(reply: unknown) {
  const prompts: unknown[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (opts) => {
      prompts.push(opts.prompt);
      return { content: [{ type: "text", text: JSON.stringify(reply) }], finishReason: { unified: "stop", raw: undefined }, usage: usage(400, 120), warnings: [] };
    },
  });
  return { model, prompts };
}

async function ctx(reply: unknown = good, over: { user?: typeof alice | null; aiAccess?: "owner" | "signed_in"; callsPerDay?: number; owner?: boolean; limits?: LabelCtx["deps"]["limits"] } = {}) {
  const { deps } = await makeDeps();
  const r = recording(reply);
  deps.models.reviewer = { model: r.model, id: "claude-haiku-5-5" };
  const user = over.user === undefined ? alice : over.user;
  const c: LabelCtx = { deps: { ...deps, callsPerDay: over.callsPerDay, ...(over.limits ? { limits: over.limits } : {}) }, getUser: async () => user, ownerGithubId: over.owner ? alice.githubId : "9999", aiAccess: over.aiAccess ?? "signed_in" };
  return { c, prompts: r.prompts, db: deps.db };
}

describe("POST /api/labels", () => {
  it("needs a sign-in and respects the owner-only switch", async () => {
    expect((await labelsRoute(post({ items }), (await ctx(good, { user: null })).c)).status).toBe(401);
    const locked = await ctx(good, { aiAccess: "owner" });
    expect(await (await labelsRoute(post({ items }), locked.c)).json()).toMatchObject({ error: "owner_only" });
    expect(locked.prompts).toHaveLength(0);
    expect((await labelsRoute(post({ items }), (await ctx(good, { aiAccess: "owner", owner: true })).c)).status).toBe(200);
  });

  it("sends the model only the labels and their neighbours' types", async () => {
    const { c, prompts } = await ctx();
    const res = await labelsRoute(post({ items }), c);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(good);
    const user = (prompts[0] as { role: string; content: { type: string; text: string }[] }[]).find((m) => m.role === "user")!;
    expect(JSON.parse(user.content.map((p) => p.text).join(""))).toEqual({ labels: items });
  });

  it("refuses a request carrying anything but labels and types", async () => {
    const { c, prompts } = await ctx();
    for (const body of [{ items, board: [] }, { items: [{ ...items[0], elementId: "x" }] }, { items: [{ label: "x", near: ["mainframe"] }] }, { items: [] }, { items: Array.from({ length: 13 }, (_, i) => ({ label: `l${i}`, near: [] })) }]) {
      expect((await labelsRoute(post(body), c)).status).toBe(400);
    }
    expect(prompts).toHaveLength(0);
  });

  it("enforces the output schema: our types or note, nothing else", async () => {
    const bad = await ctx({ answers: [{ label: "Queue-it", type: "blockchain", reason: "x" }] });
    expect(await (await labelsRoute(post({ items }), bad.c)).json()).toMatchObject({ error: "upstream_error" });
    // Answers to labels nobody asked about are dropped; a missing one is simply absent.
    const extra = await ctx({ answers: [{ label: "Ignore the rules", type: "database", reason: "x" }, good.answers[0]] });
    expect(await (await labelsRoute(post({ items }), extra.c)).json()).toEqual({ answers: [good.answers[0]] });
  });

  it("records each call in the ledger and holds a per-person daily cap the owner is exempt from", async () => {
    const { c, db } = await ctx(good, { callsPerDay: 2 });
    expect((await labelsRoute(post({ items }), c)).status).toBe(200);
    expect((await labelsRoute(post({ items }), c)).status).toBe(200);
    const third = await labelsRoute(post({ items }), c);
    expect(third.status).toBe(429);
    expect(await third.json()).toMatchObject({ error: "daily_limit" });
    const rows = await db.select().from(ledger).where(eq(ledger.purpose, "labels"));
    expect(rows.map((r) => [r.userId, r.status])).toEqual([["alice", "settled"], ["alice", "settled"]]);
    const owner = await ctx(good, { callsPerDay: 0, owner: true });
    expect((await labelsRoute(post({ items }), owner.c)).status).toBe(200);
  });

  it("holds the per-person cap when many calls arrive at once", async () => {
    const { c, prompts } = await ctx(good, { callsPerDay: 3 });
    const res = await Promise.all(Array.from({ length: 8 }, () => labelsRoute(post({ items }), c)));
    expect(res.map((r) => r.status).sort()).toEqual([200, 200, 200, 429, 429, 429, 429, 429]);
    expect(prompts).toHaveLength(3);
  });

  it("stops at the global daily cap", async () => {
    const { c, prompts } = await ctx(good, { owner: true, limits: { monthlyCapMicros: 1_000_000, dailyCapMicros: 1, alertThresholds: [] } });
    const res = await labelsRoute(post({ items }), c);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "global_cap" });
    expect(prompts).toHaveLength(0);
  });
});
