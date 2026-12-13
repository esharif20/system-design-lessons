// The reviewer: Claude Haiku questions a submitted design, with three tools. It never sees the
// rubric, the estimate bands or the reference solutions, so it cannot leak them.
import { gbpMonth, inPounds } from "@/src/contracts/money";
import { createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream, tool, type ModelMessage } from "ai";
import { and, eq, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { componentTypesPrompt } from "@/src/contracts/components";
import { DataModel, DesignGraph, graphHash, SIM_LIMITS, type Prediction, type ScenarioHidden, type ScenarioPublic, type SimEngine, type SimResult, type TestCase, type WorkloadOp } from "@/src/contracts";
import { countCosts } from "@/src/sim/counts";
import { aiSession } from "@/src/db/schema";
import { ApiFailure } from "@/src/auth/errors";
import { reserve, settle, type Outcome } from "@/src/budget/ledger";
import { approxTokens, worstCaseMicros, type Usage } from "@/src/budget/prices";
import type { ReviewDeps } from "./deps";
import { getSubmittedSession } from "./sessions";
import { REVIEW_LIMITS } from "@/src/budget/budget.config";

export const MAX_STEPS = 4; // up to three tool rounds, then a reply with tools off; each step reserves separately
export const MAX_OUTPUT_TOKENS = 400;
// Set in src/budget/budget.config.ts with the other limits.
export const MAX_TURNS_PER_SESSION = REVIEW_LIMITS.turnsPerSession;
export const MAX_SIMULATIONS_PER_TURN = REVIEW_LIMITS.simulationsPerTurn; // each run is up to 50,000 requests
export const MAX_FACTS_PER_TURN = REVIEW_LIMITS.factsPerTurn;
const TOOL_SPEC_TOKENS = 800; // the three tools' descriptions and schemas, generously
const HISTORY_MESSAGES = 20; // earlier turns drop off so the prompt stays well under Haiku's 100K step

export const REVIEWER_INSTRUCTIONS = `You review a system design that a learner has already submitted, like a senior engineer in a design review.
Ask one or two pointed questions at a time and let them reason; don't hand them a finished design.
Ground what you say in evidence: read_canvas for their design, run_simulation to test it under more load,
get_fact for the scenario's facts. Quote numbers from tool results, not from memory.
You can run at most ${MAX_SIMULATIONS_PER_TURN} simulations and look up at most ${MAX_FACTS_PER_TURN} facts per reply, so choose them well.
Never claim to know a correct answer, a reference solution or a marking scheme.
If they guessed before running and missed by a lot, you may ask what they expected and why; never mark or score a guess.
Use UK spelling and plain words, and pounds for money. Keep each reply under 150 words.
${componentTypesPrompt()}`;

// A compact view of a run for the model: no histograms or samples, which cost tokens and add nothing.
export function summariseRun(r: SimResult) {
  return {
    testCaseId: r.testCaseId,
    ops: Object.fromEntries(
      Object.entries(r.ops).map(([op, m]) => [op, { meanMs: m.meanMs, p99Ms: m.p99Ms, throughputRps: m.throughputRps, errorRate: m.errorRate }]),
    ),
    nodes: r.nodes.map((n) => ({ id: n.id, utilisation: n.utilisation, bottleneck: n.bottleneck })),
    monthlyCost: gbpMonth(r.monthlyCostUsd),
    // A cost check's label and figure are in dollars; the learner's screen is in pounds.
    invariants: r.invariants.map((i) => ({ label: inPounds(i.label), pass: i.pass, actual: /\$\d/.test(i.label) ? gbpMonth(i.actual) : i.actual })),
    ...(r.queueLagMs ? { queueLagMs: r.queueLagMs } : {}),
    ...(r.opLagMs ? { opLagMs: r.opLagMs } : {}),
    ...(r.scaledDurationS ? { scaledDurationS: r.scaledDurationS } : {}),
    warnings: r.warnings,
  };
}

// Per-turn limits live in the closure: a fresh set of tools is built for every turn. A call over a
// limit gets an error result the model can read, rather than failing the turn.
// `model`: a data-model scenario (ADR 0009): the learner's submitted model and the workload it is
// counted against. The reviewer reads the counts instead of running the simulator.
export function reviewerTools(ctx: { graph: DesignGraph; testCases: TestCase[]; facts: ScenarioHidden["facts"]; sim: SimEngine; model?: { dataModel: unknown; workload: WorkloadOp[] } }) {
  const caseIds = ctx.testCases.map((t) => t.id);
  const factIds = ctx.facts.map((f) => f.id);
  let simulations = 0;
  let facts = 0;
  const tools = {
    read_canvas: tool({
      description: "The learner's submitted design: components with their parameters, and the connections between them.",
      inputSchema: z.object({}),
      execute: async () => ctx.graph,
    }),
    ...(caseIds.length && {
      run_simulation: tool({
        description: `Run the simulator on the submitted design. testCaseId is one of: ${caseIds.join(", ")}. rpsMultiplier scales the arrival rate, e.g. 10 for ten times the load. At most ${MAX_SIMULATIONS_PER_TURN} runs per reply.`,
        inputSchema: z.object({ testCaseId: z.enum(caseIds as [string, ...string[]]), rpsMultiplier: z.number().min(0.1).max(100).default(1) }),
        execute: async ({ testCaseId, rpsMultiplier }) => {
          if (++simulations > MAX_SIMULATIONS_PER_TURN) return { error: `Simulation limit reached: ${MAX_SIMULATIONS_PER_TURN} runs per reply.` };
          const base = ctx.testCases.find((t) => t.id === testCaseId)!;
          const variant = rpsMultiplier === 1 ? base : { ...base, id: `${base.id}@x${rpsMultiplier}`, load: { ...base.load, rps: base.load.rps * rpsMultiplier } };
          return summariseRun(ctx.sim.simulate(ctx.graph, variant, { seed: base.seed, maxRequests: SIM_LIMITS.server.maxRequests }));
        },
      }),
    }),
    ...(ctx.model && {
      count_costs: tool({
        description: "The learner's data model and, per workload operation, what it costs: records looked up, round trips, records rewritten, join depth and graph hops. The counts rest on the scenario's example sizes, not the book's.",
        inputSchema: z.object({}),
        execute: async () => {
          const parsed = DataModel.safeParse(ctx.model!.dataModel);
          if (!parsed.success) return { error: ctx.model!.dataModel == null ? "No data model was submitted." : "The submitted data model is not valid." };
          return { dataModel: parsed.data, counts: countCosts(parsed.data, ctx.model!.workload) };
        },
      }),
    }),
    ...(factIds.length && {
      get_fact: tool({
        description: `A fact from the scenario's fact sheet, by id: ${factIds.join(", ")}. At most ${MAX_FACTS_PER_TURN} per reply.`,
        inputSchema: z.object({ id: z.enum(factIds as [string, ...string[]]) }),
        // The answer only: not whether the fact counts for marks.
        execute: async ({ id }) => {
          if (++facts > MAX_FACTS_PER_TURN) return { error: `Fact limit reached: ${MAX_FACTS_PER_TURN} per reply.` };
          const f = ctx.facts.find((x) => x.id === id)!;
          return { id: f.id, answer: f.answer };
        },
      }),
    }),
  };
  return tools;
}

const PREDICTIONS_SHOWN = 8; // the latest few; older guesses add tokens and little else

// Their guesses before runs (GH-58), one line each, newest last. Skipped ones carry no guess.
export function predictionLines(predictions: Prediction[], graph: DesignGraph, scenario: ScenarioPublic): string {
  const hash = graphHash(graph);
  const name = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  const ms = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
  const lines = predictions
    .filter((p) => !p.skipped && p.guess && p.actual)
    .slice(-PREDICTIONS_SHOWN)
    .map((p) => {
      const tc = scenario.testCases.find((t) => t.id === p.testCaseId)?.label ?? p.testCaseId;
      const probe = p.probeId ? `, probe "${scenario.probes?.find((x) => x.id === p.probeId)?.label ?? p.probeId}"` : "";
      const older = p.graphHash === hash ? "" : " (an earlier version of the design)";
      return `- ${tc}${probe}${older}: guessed ${name(p.guess!.nodeId)} strains first and ${p.op} p99 ${ms(p.guess!.p99Ms)}; the run gave ${name(p.actual!.nodeId)} and ${ms(p.actual!.p99Ms)}.`;
    });
  return lines.join("\n");
}

function contextMessage(scenario: ScenarioPublic, notesMd: string | null, estimates: Record<string, number> | null, predictions = ""): string {
  const est = scenario.estimates.map((e) => `- ${e.label}: ${estimates?.[e.id] ?? "not given"} ${e.unit}`).join("\n");
  const guesses = predictions ? `\n\nTheir guesses before running (context only, never graded):\n${predictions}` : "";
  return `Scenario: ${scenario.title}\n\n${scenario.briefMd}\n\nTheir estimates:\n${est}\n\nTheir notes:\n${notesMd || "(none)"}${guesses}`;
}

// Counts the turn against the session's limit, atomically so two tabs cannot both take the last one.
async function takeTurn(deps: ReviewDeps, sessionId: string): Promise<() => Promise<void>> {
  const took = await deps.db
    .update(aiSession)
    .set({ reviewTurns: sql`${aiSession.reviewTurns} + 1` })
    .where(and(eq(aiSession.id, sessionId), lt(aiSession.reviewTurns, MAX_TURNS_PER_SESSION)))
    .returning({ id: aiSession.id });
  if (took.length === 0) throw new ApiFailure("daily_limit", `This attempt has had its ${MAX_TURNS_PER_SESSION} review turns. Start a new session to go again.`);
  // Gives the turn back when it never reached the model (the budget refused it).
  return async () => {
    await deps.db.update(aiSession).set({ reviewTurns: sql`${aiSession.reviewTurns} - 1` }).where(eq(aiSession.id, sessionId));
  };
}

// One reviewer turn, streamed as an AI SDK UI message stream. Throws ApiFailure before streaming
// (not submitted, turn limit, budget refused); after that, failures end the stream and still
// settle the ledger. `signal` is the request's: a client disconnect aborts the model call.
export async function reviewTurn(
  deps: ReviewDeps,
  userId: string,
  owner: boolean,
  body: { sessionId: string; message: string },
  signal?: AbortSignal,
): Promise<Response> {
  const session = await getSubmittedSession(deps.db, userId, body.sessionId);
  const scenario = deps.content.scenario(session.scenarioId);
  const graph = DesignGraph.parse(session.graph);
  // Only the facts reach the tools: the rubric and bands stay out of reach by construction.
  const tools = reviewerTools({
    graph,
    testCases: scenario.testCases,
    facts: deps.content.hidden(session.scenarioId).facts,
    sim: deps.sim,
    ...(scenario.grading === "model" ? { model: { dataModel: session.dataModel, workload: scenario.workload ?? [] } } : {}),
  });

  const history: ModelMessage[] = session.transcript.slice(-HISTORY_MESSAGES).map((m) => ({ role: m.role, content: m.text }));
  const messages: ModelMessage[] = [
    { role: "user", content: contextMessage(scenario, session.notesMd, session.estimates, predictionLines(session.predictions ?? [], graph, scenario)) },
    ...history,
    { role: "user", content: body.message },
  ];

  // Each model step reserves its own worst case from its own prompt, which grows with every tool
  // round and may cross Haiku's long-context line, and settles from its own usage.
  const model = deps.models.reviewer;
  const reserveStep = (stepMessages: unknown) =>
    reserve(deps, {
      userId,
      owner,
      purpose: "review",
      model: model.id,
      worstCaseMicros: worstCaseMicros(model.id, {
        promptTokens: approxTokens(REVIEWER_INSTRUCTIONS + JSON.stringify(stepMessages)) + TOOL_SPEC_TOKENS,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
      }),
    });

  const giveBack = await takeTurn(deps, session.id);
  const open: string[] = [];
  try {
    open.push((await reserveStep(messages)).id); // before streaming, so a refusal is a plain JSON error
  } catch (e) {
    await giveBack();
    throw e;
  }
  const settleNext = (outcome: Outcome) => {
    const id = open.shift();
    return id ? settle(deps, id, outcome).catch((e) => console.error("settle failed", e)) : undefined;
  };
  // A step that was sent but whose usage is unknown settles at its worst case: it may be billed.
  const settleRest = async () => {
    while (open.length) await settleNext("reserved");
  };

  // The learner saw every step's text, so the transcript keeps all of it. Saved once, never empty.
  const texts: string[] = [];
  let saved = false;
  const saveTurn = async () => {
    const text = texts.join("\n\n").trim();
    if (saved || !text) return;
    saved = true;
    const turn = [
      { role: "user" as const, text: body.message },
      { role: "assistant" as const, text },
    ];
    await deps.db
      .update(aiSession)
      .set({ transcript: sql`${aiSession.transcript} || ${JSON.stringify(turn)}::jsonb` })
      .where(eq(aiSession.id, session.id))
      .catch((e) => console.error("saving the review turn failed", e));
  };
  const finish = async () => {
    await saveTurn();
    await settleRest();
  };

  const result = streamText({
    model: model.model,
    instructions: REVIEWER_INSTRUCTIONS,
    messages,
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 1,
    abortSignal: signal,
    // One tool call at a time, so the per-turn limits bite in order.
    toolCallConcurrency: 1,
    providerOptions: { anthropic: { disableParallelToolUse: true } },
    prepareStep: async ({ stepNumber, messages: stepMessages }) => {
      // A refusal here ends the stream; the steps already run are settled from their usage.
      if (stepNumber > 0) open.push((await reserveStep(stepMessages)).id);
      // The last step must answer in words: a turn that ends on a tool call says nothing.
      return stepNumber === MAX_STEPS - 1 ? { toolChoice: "none" as const } : {};
    },
    onStepEnd: async (step) => {
      if (step.text) texts.push(step.text);
      const usage: Usage = step.usage;
      await settleNext(step.finishReason === "error" || usage.inputTokens === undefined ? "reserved" : usage);
    },
    onStepError: async () => {
      await settleNext("reserved");
    },
    onEnd: finish,
    onError: async ({ error }) => {
      if (!(error instanceof ApiFailure)) console.error("reviewer stream failed", error);
      await finish();
    },
    onAbort: finish,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      // A budget refusal mid-turn says so; anything else stays generic.
      onError: (e) => (e instanceof ApiFailure ? e.message : "The reviewer stopped unexpectedly. Try again."),
    }),
  });
}
