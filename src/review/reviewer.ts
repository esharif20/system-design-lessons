// The reviewer: Claude Haiku questions a submitted design, with three tools. It never sees the
// rubric, the estimate bands or the reference solutions, so it cannot leak them.
import { createUIMessageStreamResponse, isStepCount, streamText, toUIMessageStream, tool, type ModelMessage } from "ai";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { DesignGraph, SIM_LIMITS, type ScenarioHidden, type ScenarioPublic, type SimEngine, type SimResult } from "@/src/contracts";
import { aiSession } from "@/src/db/schema";
import { ApiFailure } from "@/src/auth/errors";
import { reserve, settle, type Outcome } from "@/src/budget/ledger";
import { approxTokens, worstCaseMicros, type Usage } from "@/src/budget/prices";
import type { ReviewDeps } from "./deps";
import { getSubmittedSession } from "./sessions";

export const MAX_STEPS = 4; // up to three tool rounds and a reply; each step reserves separately
export const MAX_OUTPUT_TOKENS = 400;
const TOOL_SPEC_TOKENS = 800; // the three tools' descriptions and schemas, generously
const HISTORY_MESSAGES = 20; // earlier turns drop off so the prompt stays well under Haiku's 100K step

export const REVIEWER_INSTRUCTIONS = `You review a system design that a learner has already submitted, like a senior engineer in a design review.
Ask one or two pointed questions at a time and let them reason; don't hand them a finished design.
Ground what you say in evidence: read_canvas for their design, run_simulation to test it under more load,
get_fact for the scenario's facts. Quote numbers from tool results, not from memory.
Never claim to know a correct answer, a reference solution or a marking scheme.
Use UK spelling and plain words. Keep each reply under 150 words.`;

// A compact view of a run for the model: no histograms or samples, which cost tokens and add nothing.
export function summariseRun(r: SimResult) {
  return {
    testCaseId: r.testCaseId,
    ops: Object.fromEntries(
      Object.entries(r.ops).map(([op, m]) => [op, { meanMs: m.meanMs, p99Ms: m.p99Ms, throughputRps: m.throughputRps, errorRate: m.errorRate }]),
    ),
    nodes: r.nodes.map((n) => ({ id: n.id, utilisation: n.utilisation, bottleneck: n.bottleneck })),
    monthlyCostUsd: r.monthlyCostUsd,
    invariants: r.invariants.map((i) => ({ label: i.label, pass: i.pass, actual: i.actual })),
    ...(r.queueLagMs ? { queueLagMs: r.queueLagMs } : {}),
    ...(r.scaledDurationS ? { scaledDurationS: r.scaledDurationS } : {}),
    warnings: r.warnings,
  };
}

export function reviewerTools(ctx: { graph: DesignGraph; scenario: ScenarioPublic; hidden: ScenarioHidden; sim: SimEngine }) {
  const caseIds = ctx.scenario.testCases.map((t) => t.id) as [string, ...string[]];
  const factIds = ctx.hidden.facts.map((f) => f.id) as [string, ...string[]];
  return {
    read_canvas: tool({
      description: "The learner's submitted design: components with their parameters, and the connections between them.",
      inputSchema: z.object({}),
      execute: async () => ctx.graph,
    }),
    run_simulation: tool({
      description: `Run the simulator on the submitted design. testCaseId is one of: ${caseIds.join(", ")}. rpsMultiplier scales the arrival rate, e.g. 10 for ten times the load.`,
      inputSchema: z.object({ testCaseId: z.enum(caseIds), rpsMultiplier: z.number().min(0.1).max(100).default(1) }),
      execute: async ({ testCaseId, rpsMultiplier }) => {
        const base = ctx.scenario.testCases.find((t) => t.id === testCaseId)!;
        const variant = rpsMultiplier === 1 ? base : { ...base, id: `${base.id}@x${rpsMultiplier}`, load: { ...base.load, rps: base.load.rps * rpsMultiplier } };
        return summariseRun(ctx.sim.simulate(ctx.graph, variant, { seed: base.seed, maxRequests: SIM_LIMITS.server.maxRequests }));
      },
    }),
    get_fact: tool({
      description: `A fact from the scenario's fact sheet, by id: ${factIds.join(", ")}.`,
      inputSchema: z.object({ id: z.enum(factIds) }),
      // The answer only: not whether the fact counts for marks.
      execute: async ({ id }) => {
        const f = ctx.hidden.facts.find((x) => x.id === id)!;
        return { id: f.id, answer: f.answer };
      },
    }),
  };
}

function contextMessage(scenario: ScenarioPublic, notesMd: string | null, estimates: Record<string, number> | null): string {
  const est = scenario.estimates.map((e) => `- ${e.label}: ${estimates?.[e.id] ?? "not given"} ${e.unit}`).join("\n");
  return `Scenario: ${scenario.title}\n\n${scenario.briefMd}\n\nTheir estimates:\n${est}\n\nTheir notes:\n${notesMd || "(none)"}`;
}

// One reviewer turn, streamed as an AI SDK UI message stream. Throws ApiFailure before streaming
// (not submitted, budget refused); after that, failures end the stream and still settle the ledger.
export async function reviewTurn(deps: ReviewDeps, userId: string, owner: boolean, body: { sessionId: string; message: string }): Promise<Response> {
  const session = await getSubmittedSession(deps.db, userId, body.sessionId);
  const scenario = deps.content.scenario(session.scenarioId);
  const hidden = deps.content.hidden(session.scenarioId);
  const graph = DesignGraph.parse(session.graph);

  const tools = reviewerTools({ graph, scenario, hidden, sim: deps.sim });
  const history: ModelMessage[] = session.transcript.slice(-HISTORY_MESSAGES).map((m) => ({ role: m.role, content: m.text }));
  const messages: ModelMessage[] = [
    { role: "user", content: contextMessage(scenario, session.notesMd, session.estimates) },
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

  // The first step reserves before streaming, so a refusal is a plain JSON error.
  const open: string[] = [(await reserveStep(messages)).id];
  const settleNext = (outcome: Outcome) => {
    const id = open.shift();
    return id ? settle(deps, id, outcome).catch((e) => console.error("settle failed", e)) : undefined;
  };
  // Whatever is still open when the stream stops was sent with unknown usage: settle at worst case.
  const settleRest = async () => {
    while (open.length) await settleNext("reserved");
  };

  const result = streamText({
    model: model.model,
    instructions: REVIEWER_INSTRUCTIONS,
    messages,
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: 1,
    prepareStep: async ({ stepNumber, messages: stepMessages }) => {
      // A refusal here ends the stream; the steps already run are settled from their usage.
      if (stepNumber > 0) open.push((await reserveStep(stepMessages)).id);
      return {};
    },
    onStepEnd: async (step) => {
      await settleNext(step.usage as Usage);
    },
    onEnd: async ({ text }) => {
      const turn = [
        { role: "user" as const, text: body.message },
        { role: "assistant" as const, text },
      ];
      await deps.db
        .update(aiSession)
        .set({ transcript: sql`${aiSession.transcript} || ${JSON.stringify(turn)}::jsonb` })
        .where(sql`${aiSession.id} = ${session.id}`);
      await settleRest();
    },
    onError: async ({ error }) => {
      if (!(error instanceof ApiFailure)) console.error("reviewer stream failed", error);
      await settleRest();
    },
    onAbort: async () => {
      await settleRest();
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream, onError: () => "The reviewer stopped unexpectedly. Try again." }),
  });
}
