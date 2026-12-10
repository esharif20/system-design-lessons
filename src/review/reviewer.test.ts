import { eq } from "drizzle-orm";
import { BUDGET } from "@/src/budget/budget.config";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import type { SimEngine, TestCase } from "@/src/contracts";
import { SIM_LIMITS } from "@/src/contracts";
import { aiSession, ledger } from "@/src/db/schema";
import { alice, makeDeps, streamModel, uiEvents, NOW } from "./__fixtures__/deps";
import { graph, scenarioHidden, scenarioPublic } from "./__fixtures__/scenario";
import { predictionLines, reviewerTools } from "./reviewer";
import { graphHash } from "@/src/contracts";
import { modelOf, scenario as modelScenario } from "./__fixtures__/modelScenario";
import { reviewRoute, type RouteCtx } from "./routes";
import { getOwnSession, startSession } from "./sessions";
import { engine as simEngine } from "@/src/sim";
import { submit } from "./submit";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const ID = "test-book.1.counter";
const post = (body: unknown) => new Request("http://test/api/review", { method: "POST", body: JSON.stringify(body) });

async function setup(model: ReturnType<typeof streamModel>, opts: { submitted?: boolean; sim?: SimEngine } = {}) {
  const { deps } = await makeDeps({ ...(opts.sim ? { sim: opts.sim } : {}) });
  deps.models.reviewer = { model, id: "claude-haiku-5-5" };
  const { sessionId } = await startSession(deps, alice, false, ID);
  if (opts.submitted !== false) await submit(deps.db, "alice", { sessionId, graph, notesMd: "One app server.", componentNotes: {}, estimates: { peak_rps: 900 } });
  const ctx: RouteCtx = { deps, getUser: async () => alice, ownerGithubId: "9999", aiAccess: "signed_in" };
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
    const tools = reviewerTools({ graph, testCases: scenarioPublic.testCases, facts: scenarioHidden.facts, sim: simEngine });
    for (const f of scenarioHidden.facts) {
      const out = JSON.stringify(await tools.get_fact!.execute!({ id: f.id }, { toolCallId: "x", messages: [] } as never));
      expect(out).not.toContain("RUBRIC-SECRET");
      expect(out).not.toContain("matters");
      for (const b of scenarioHidden.estimateBands) {
        expect(out).not.toContain(String(b.low));
        expect(out).not.toContain(String(b.high));
      }
    }
  });

  it("counts the submitted data model for a data-model scenario, and offers no simulator (ADR 0009)", async () => {
    const workload = modelScenario.workload!;
    const tools = reviewerTools({ graph, testCases: [], facts: scenarioHidden.facts, sim: simEngine, model: { dataModel: modelOf("copied"), workload } });
    expect(tools.run_simulation).toBeUndefined();
    const out = (await tools.count_costs!.execute!({}, { toolCallId: "t", messages: [] } as never)) as { counts: { op: string; copiesUpdated: number }[] };
    expect(out.counts.find((c) => c.op === "rename-org")?.copiesUpdated).toBe(16);
    const none = reviewerTools({ graph, testCases: [], facts: [], sim: simEngine, model: { dataModel: null, workload } });
    expect(await none.count_costs!.execute!({}, { toolCallId: "t", messages: [] } as never)).toEqual({ error: "No data model was submitted." });
    expect(reviewerTools({ graph, testCases: scenarioPublic.testCases, facts: [], sim: simEngine }).count_costs).toBeUndefined();
  });

  it("refuses ids that are not on the fact sheet", () => {
    const tools = reviewerTools({ graph, testCases: scenarioPublic.testCases, facts: scenarioHidden.facts, sim: simEngine });
    expect(tools.get_fact!.inputSchema).toBeDefined();
    const schema = tools.get_fact!.inputSchema as unknown as { safeParse(v: unknown): { success: boolean } };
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

  // GH-39: the production caps (BUDGET, not test limits) against spend already in the ledger. A signed-in
  // non-owner is refused once today's settled spend fills the daily cap, and nothing is reserved.
  it("refuses a signed-in non-owner once real spend fills the daily cap, before the model runs", async () => {
    const model = streamModel({ text: "hi" });
    const { deps, ctx, sessionId } = await setup(model);
    await deps.db.insert(ledger).values({ id: "earlier", userId: "bob", purpose: "review", model: "claude-haiku-5-5", reservedMicros: BUDGET.dailyCapMicros, costMicros: BUDGET.dailyCapMicros, status: "settled", createdAt: NOW });
    const res = await reviewRoute(post({ sessionId, message: "hi" }), ctx);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "global_cap" });
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await deps.db.select().from(ledger)).toHaveLength(1);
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

describe("review findings", () => {
  const settledRows = async (deps: Awaited<ReturnType<typeof setup>>["deps"]) => {
    let rows = await deps.db.select().from(ledger);
    await vi.waitFor(async () => {
      rows = await deps.db.select().from(ledger);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.status === "settled")).toBe(true);
    });
    return rows;
  };

  it("1: a step that errors mid-stream settles at its reserved amount", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, ctx, sessionId } = await setup(streamModel({ error: "overloaded" }));
    await uiEvents(await reviewRoute(post({ sessionId, message: "hi" }), ctx));
    const [row] = await settledRows(deps);
    expect(row.costMicros).toBe(row.reservedMicros);
  });

  it("1: a provider call that rejects settles at its reserved amount", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, ctx, sessionId } = await setup(streamModel({ reject: "socket hang up" }));
    await uiEvents(await reviewRoute(post({ sessionId, message: "hi" }), ctx));
    const rows = await settledRows(deps);
    expect(rows.every((r) => r.costMicros === r.reservedMicros)).toBe(true);
  });

  it("1: a client disconnect settles the open step at its reserved amount", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, ctx, sessionId } = await setup(streamModel({ text: "a long reply", delayMs: 200 }));
    const abort = new AbortController();
    const req = new Request("http://test/api/review", { method: "POST", body: JSON.stringify({ sessionId, message: "hi" }), signal: abort.signal });
    const res = await reviewRoute(req, ctx);
    const reader = res.body!.getReader();
    await reader.read();
    abort.abort();
    await reader.cancel().catch(() => {});
    const [row] = await settledRows(deps);
    expect(row.costMicros).toBe(row.reservedMicros);
  });

  it("2: runs the last step with tools off and never saves an empty reply", async () => {
    const fact = { tool: "get_fact", input: { id: "traffic" } };
    const model = streamModel({ tool: "read_canvas", input: {} }, { tool: "read_canvas", input: {} }, fact, { text: "Here is what I see." });
    const { deps, ctx, sessionId } = await setup(model);
    await uiEvents(await reviewRoute(post({ sessionId, message: "Look at everything" }), ctx));
    expect(model.doStreamCalls).toHaveLength(4);
    expect(model.doStreamCalls[3].toolChoice).toEqual({ type: "none" });
    await settledRows(deps);
    await vi.waitFor(async () => expect((await getOwnSession(deps.db, "alice", sessionId)).transcript.at(-1)).toEqual({ role: "assistant", text: "Here is what I see." }));
  });

  it("2: does not save an assistant turn with no text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, ctx, sessionId } = await setup(streamModel({ text: "" }));
    await uiEvents(await reviewRoute(post({ sessionId, message: "hi" }), ctx));
    await settledRows(deps);
    expect((await getOwnSession(deps.db, "alice", sessionId)).transcript.filter((t) => t.role === "assistant" && !t.text)).toEqual([]);
  });

  it("3: runs at most 3 simulations a turn, one tool call at a time", async () => {
    let runs = 0;
    const sim: SimEngine = { ...simEngine, simulate: (g, tc, o) => (runs++, simEngine.simulate(g, tc, o)) };
    const calls = Array.from({ length: 12 }, (_, k) => ({ tool: "run_simulation", input: { testCaseId: "base", rpsMultiplier: k + 1 } }));
    const model = streamModel({ calls }, { text: "Done." });
    const { ctx, sessionId } = await setup(model, { sim });
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "Run everything" }), ctx));
    expect(runs).toBe(3);
    expect(events.filter((e) => e.type === "tool-output-available" && JSON.stringify(e.output).includes("limit"))).toHaveLength(9);
    expect(model.doStreamCalls[0].providerOptions?.anthropic).toMatchObject({ disableParallelToolUse: true });
  });

  it("5: answers at most 2 get_fact calls a turn", async () => {
    const calls = scenarioHidden.facts.map((f) => ({ tool: "get_fact", input: { id: f.id } }));
    const { ctx, sessionId } = await setup(streamModel({ calls }, { text: "Done." }));
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "List every fact" }), ctx));
    const outputs = events.filter((e) => e.type === "tool-output-available").map((e) => JSON.stringify(e.output));
    expect(outputs.filter((o) => o.includes("answer"))).toHaveLength(2);
    expect(outputs.filter((o) => o.includes("limit"))).toHaveLength(1);
  });

  it("4: refuses the 26th review turn in a session with daily_limit", async () => {
    const { deps, ctx, sessionId } = await setup(streamModel({ text: "ok" }));
    await deps.db.update(aiSession).set({ reviewTurns: 25 }).where(eq(aiSession.id, sessionId));
    const res = await reviewRoute(post({ sessionId, message: "one more" }), ctx);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "daily_limit" });
  });

  it("4: counts each turn", async () => {
    const { deps, ctx, sessionId } = await setup(streamModel({ text: "ok" }));
    await uiEvents(await reviewRoute(post({ sessionId, message: "one" }), ctx));
    expect((await getOwnSession(deps.db, "alice", sessionId)).reviewTurns).toBe(1);
  });

  it("minor: a budget refusal mid-turn shows its own message and keeps the text already sent", async () => {
    const steps = () => streamModel({ calls: [{ tool: "get_fact", input: { id: "traffic" } }] }, { text: "never sent" });
    const probe = await setup(steps());
    await uiEvents(await reviewRoute(post({ sessionId: probe.sessionId, message: "Traffic?" }), probe.ctx));
    await vi.waitFor(async () => expect(await probe.deps.db.select().from(ledger)).toHaveLength(2));
    const firstStep = Math.min(...(await probe.deps.db.select().from(ledger)).map((r) => r.reservedMicros));
    const { deps, ctx, sessionId } = await setup(steps());
    const tight = { ...ctx, deps: { ...deps, limits: { monthlyCapMicros: 1_000_000, dailyCapMicros: firstStep, alertThresholds: [] } } };
    const events = await uiEvents(await reviewRoute(post({ sessionId, message: "Traffic?" }), tight));
    expect(JSON.stringify(events.find((e) => e.type === "error"))).toContain("Today's AI budget is used up");
  });
});

describe("predictionLines (GH-58)", () => {
  const base = { testCaseId: "base", at: "2026-12-10T10:00:00Z", op: "read" };
  it("quotes each guess against the run, marks older designs and leaves out skips", () => {
    const labelled = { ...graph, nodes: graph.nodes.map((n) => (n.id === "app" ? { ...n, label: "API" } : n)) };
    const lines = predictionLines([
      { ...base, graphHash: graphHash(graph), skipped: false, guess: { nodeId: "web", p99Ms: 50 }, actual: { nodeId: "app", p99Ms: 2100 } },
      { ...base, graphHash: "old", skipped: false, guess: { nodeId: "app", p99Ms: 30 }, actual: { nodeId: "app", p99Ms: 40 } },
      { ...base, graphHash: graphHash(graph), skipped: true },
    ], labelled, scenarioPublic);
    expect(lines.split("\n")).toEqual([
      "- Normal day: guessed web strains first and read p99 50 ms; the run gave API and 2.1 s.",
      "- Normal day (an earlier version of the design): guessed API strains first and read p99 30 ms; the run gave API and 40 ms.",
    ]);
  });
});

