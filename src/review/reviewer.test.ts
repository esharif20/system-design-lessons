import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { SimEngine, TestCase } from "@/src/contracts";
import { SIM_LIMITS } from "@/src/contracts";
import { ledger } from "@/src/db/schema";
import { alice, makeDeps, streamModel, uiEvents } from "./__fixtures__/deps";
import { graph, scenarioHidden, scenarioPublic } from "./__fixtures__/scenario";
import { reviewerTools } from "./reviewer";
import { reviewRoute, type RouteCtx } from "./routes";
import { getOwnSession, startSession } from "./sessions";
import { engine as simEngine } from "@/src/sim";
import { submit } from "./submit";

const ID = "test-book.1.counter";
const post = (body: unknown) => new Request("http://test/api/review", { method: "POST", body: JSON.stringify(body) });

async function setup(model: ReturnType<typeof streamModel>, opts: { submitted?: boolean; sim?: SimEngine } = {}) {
  const { deps } = await makeDeps({ ...(opts.sim ? { sim: opts.sim } : {}) });
  deps.models.reviewer = { model, id: "claude-haiku-5-5" };
  const { sessionId } = await startSession(deps, alice, false, ID);
  if (opts.submitted !== false) await submit(deps.db, "alice", { sessionId, graph, notesMd: "One app server.", componentNotes: {}, estimates: { peak_rps: 900 } });
  const ctx: RouteCtx = { deps, getUser: async () => alice, ownerGithubId: "9999" };
  return { deps, ctx, sessionId };
}

const toolInput = (events: Record<string, unknown>[]) => events.find((e) => e.type === "tool-input-available")!;
const toolOutput = (events: Record<string, unknown>[]) => events.find((e) => e.type === "tool-output-available")!;

describe("attempt first", () => {
  it("refuses a review before submit, without reserving or calling the model", async () => {
    const model = streamModel({ text: "hi" });
    const { deps, ctx, sessionId } = await setup(model, { submitted: false });
    const res = await reviewRoute(post({ sessionId, message: "Is my design right?" }), ctx);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "bad_request" });
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await deps.db.select().from(ledger)).toHaveLength(0);
  });

  it("needs a sign-in", async () => {
    const { ctx, sessionId } = await setup(streamModel({ text: "hi" }));
    const res = await reviewRoute(post({ sessionId, message: "hi" }), { ...ctx, getUser: async () => null });
    expect(res.status).toBe(401);
  });
});

describe("tool paths", () => {
  it("read_canvas: returns the submitted graph", async () => {
    const { ctx, sessionId } = await setup(streamModel({ tool: "read_canvas", input: {} }, { text: "Two instances, then." }));
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "Look at my design" }), ctx));
    expect(toolInput(events).toolName).toBe("read_canvas");
    expect(toolInput(events).input).toEqual({});
    expect(toolOutput(events).output).toEqual(graph);
  });

  it("run_simulation: runs the variant on the server budget", async () => {
    const seen: { tc: TestCase; opts: unknown }[] = [];
    const sim: SimEngine = { ...simEngine, simulate: (g, tc, opts) => (seen.push({ tc, opts }), simEngine.simulate(g, tc, opts)) };
    const { ctx, sessionId } = await setup(streamModel({ tool: "run_simulation", input: { testCaseId: "base", rpsMultiplier: 10 } }, { text: "At 10x it saturates." }), { sim });
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "What about ten times the load?" }), ctx));
    expect(toolInput(events).toolName).toBe("run_simulation");
    expect(toolInput(events).input).toEqual({ testCaseId: "base", rpsMultiplier: 10 });
    expect(seen).toHaveLength(1);
    expect(seen[0].tc.load.rps).toBe(1_000);
    expect(seen[0].tc.id).not.toBe("base"); // a variant never shares the base case's cache key
    expect(seen[0].opts).toEqual({ seed: 1, maxRequests: SIM_LIMITS.server.maxRequests });
    const out = toolOutput(events).output as Record<string, unknown>;
    expect(out).toHaveProperty("nodes");
    expect(JSON.stringify(out)).not.toContain("histogram");
  });

  it("get_fact: returns the fact's answer", async () => {
    const { ctx, sessionId } = await setup(streamModel({ tool: "get_fact", input: { id: "traffic" } }, { text: "About 1,000 a second." }));
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "How busy is it?" }), ctx));
    expect(toolInput(events).toolName).toBe("get_fact");
    expect(toolInput(events).input).toEqual({ id: "traffic" });
    expect(toolOutput(events).output).toEqual({ id: "traffic", answer: "About 1,000 views a second at peak." });
  });

  it("answers without a tool when none is needed", async () => {
    const { ctx, sessionId } = await setup(streamModel({ text: "Why one server?" }));
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "hello" }), ctx));
    expect(events.some((e) => e.type === "tool-input-available")).toBe(false);
    expect(events.filter((e) => e.type === "text-delta").map((e) => e.delta).join("")).toBe("Why one server?");
  });
});

describe("get_fact", () => {
  it("never returns the rubric, the bands or whether a fact counts", async () => {
    const tools = reviewerTools({ graph, scenario: scenarioPublic, hidden: scenarioHidden, sim: simEngine });
    for (const f of scenarioHidden.facts) {
      const out = JSON.stringify(await tools.get_fact.execute!({ id: f.id }, { toolCallId: "x", messages: [] } as never));
      expect(out).not.toContain("RUBRIC-SECRET");
      expect(out).not.toContain("matters");
      for (const b of scenarioHidden.estimateBands) {
        expect(out).not.toContain(String(b.low));
        expect(out).not.toContain(String(b.high));
      }
    }
  });

  it("refuses ids that are not on the fact sheet", () => {
    const tools = reviewerTools({ graph, scenario: scenarioPublic, hidden: scenarioHidden, sim: simEngine });
    expect(tools.get_fact.inputSchema).toBeDefined();
    const schema = tools.get_fact.inputSchema as unknown as { safeParse(v: unknown): { success: boolean } };
    expect(schema.safeParse({ id: "bottleneck" }).success).toBe(false);
  });
});

describe("each turn", () => {
  it("reserves and settles each model step on its own, and saves the transcript", async () => {
    const { deps, ctx, sessionId } = await setup(streamModel({ tool: "get_fact", input: { id: "traffic" } }, { text: "Noted." }));
    await uiEvents(await reviewRoute(post({ sessionId, message: "Traffic?" }), ctx));
    await vi.waitFor(async () => expect((await deps.db.select().from(ledger)).every((r) => r.status === "settled")).toBe(true));
    const rows = (await deps.db.select().from(ledger)).sort((a, b) => a.reservedMicros - b.reservedMicros);
    expect(rows.map((r) => r.purpose)).toEqual(["review", "review"]);
    // Haiku $0.10 / $0.50 per 1M. Step 1: 1000 in, 50 out. Step 2: 1200 in, 80 out.
    expect(rows.map((r) => r.costMicros).sort((a, b) => a! - b!)).toEqual([125, 160]);
    // Step 2's prompt carries step 1's tool call and result, so it reserves more.
    expect(rows[1].reservedMicros).toBeGreaterThan(rows[0].reservedMicros);
    for (const r of rows) expect(r.reservedMicros).toBeGreaterThanOrEqual(r.costMicros!);
    await vi.waitFor(async () => expect((await getOwnSession(deps.db, "alice", sessionId)).transcript).toEqual([
      { role: "user", text: "Traffic?" },
      { role: "assistant", text: "Noted." },
    ]));
  });

  it("stops at a step the budget refuses, keeping what already ran", async () => {
    const steps = () => streamModel({ tool: "get_fact", input: { id: "traffic" } }, { text: "never sent" });
    // Learn the first step's reservation, then allow exactly that much for the day.
    const probe = await setup(steps());
    await uiEvents(await reviewRoute(post({ sessionId: probe.sessionId, message: "Traffic?" }), probe.ctx));
    await vi.waitFor(async () => expect(await probe.deps.db.select().from(ledger)).toHaveLength(2));
    const firstStep = Math.min(...(await probe.deps.db.select().from(ledger)).map((r) => r.reservedMicros));

    const model = steps();
    const { deps, ctx, sessionId } = await setup(model);
    const tight = { ...ctx, deps: { ...deps, limits: { monthlyCapMicros: 1_000_000, dailyCapMicros: firstStep, alertThresholds: [] } } };
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "Traffic?" }), tight));
    expect(events.some((e) => e.type === "error")).toBe(true);
    expect(model.doStreamCalls).toHaveLength(1);
    await vi.waitFor(async () => expect((await deps.db.select().from(ledger)).map((r) => [r.status, r.costMicros])).toEqual([["settled", 125]]));
  });

  it("is refused with 503 when the monthly budget is gone, before the model runs", async () => {
    const model = streamModel({ text: "hi" });
    const { deps, ctx, sessionId } = await setup(model);
    const res = await reviewRoute(post({ sessionId, message: "hi" }), { ...ctx, deps: { ...deps, limits: { monthlyCapMicros: 1, dailyCapMicros: 1, alertThresholds: [] } } });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: "budget_exhausted" });
    expect(model.doStreamCalls).toHaveLength(0);
  });

  it("passes the earlier turns back to the model", async () => {
    const model = streamModel({ text: "first" }, { text: "second" });
    const { deps, ctx, sessionId } = await setup(model);
    await uiEvents(await reviewRoute(post({ sessionId, message: "one" }), ctx));
    await vi.waitFor(async () => expect((await deps.db.select().from(ledger).where(eq(ledger.status, "settled")))).toHaveLength(1));
    await uiEvents(await reviewRoute(post({ sessionId, message: "two" }), ctx));
    const prompt = JSON.stringify(model.doStreamCalls[1].prompt);
    expect(prompt).toContain("first");
    expect(prompt).toContain("One app server."); // their notes
    expect(prompt).not.toContain("RUBRIC-SECRET");
  });
});
