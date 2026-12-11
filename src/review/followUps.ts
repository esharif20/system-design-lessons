// GH-87: two hidden-data routes, both without a model call.
//   POST /api/clarify/missed {sessionId}           -> the facts that matter not yet asked, with the
//                                                     assumption to state instead (never the answer)
//   POST /api/followups {sessionId, graph?|model?}  -> 2-3 interviewer questions filled with this
//                                                     attempt's numbers (never the answer guide)
// Same session ownership as clarify: the caller must own the session, which a daily-limited
// /api/session started.
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { DataModel, DesignGraph, SIM_LIMITS, type FactTag } from "@/src/contracts";
import { ApiFailure } from "@/src/auth/errors";
import { REVIEW_LIMITS } from "@/src/budget/budget.config";
import { aiSession } from "@/src/db/schema";
import { countCosts } from "@/src/sim/counts";
import { pickFollowUps, type AskedFollowUp, type Attempt } from "@/src/scenario/followUps";
import { parseBody } from "@/src/auth/errors";
import type { ReviewDeps } from "./deps";
import { run, signedIn, type RouteCtx } from "./routes";
import { getOwnSession } from "./sessions";

export const MissedRequest = z.object({ sessionId: z.string() });
export type MissedFact = { id: string; topic: string; tag: FactTag; assume: string };
export type MissedResponse = { missed: MissedFact[] };

// The server simulates what it is sent, so the design is capped at what a board can hold: the
// Inspector's fanout ceiling, and far more parts than any of our scenarios needs.
export const FOLLOWUP_LIMITS = { nodes: 60, edges: 200, fanout: 100, entities: 60, relationships: 200 } as const;
const L = FOLLOWUP_LIMITS;
const CappedGraph = DesignGraph.refine((g) => g.nodes.length <= L.nodes && g.edges.length <= L.edges && g.edges.every((e) => e.fanout <= L.fanout), {
  message: `a design is at most ${L.nodes} parts, ${L.edges} arrows and ${L.fanout} parallel calls an arrow`,
});
const CappedModel = DataModel.refine((m) => m.entities.length <= L.entities && m.relationships.length <= L.relationships, {
  message: `a data model is at most ${L.entities} entities and ${L.relationships} relationships`,
});
export const FollowUpsRequest = z.object({ sessionId: z.string(), graph: CappedGraph.optional(), model: CappedModel.optional() });

// A run counts as one of the session's review turns, taken atomically like the reviewer's, so a
// session can make only so many server simulations whichever route asks for them.
async function takeRun(deps: ReviewDeps, sessionId: string): Promise<void> {
  const took = await deps.db
    .update(aiSession)
    .set({ reviewTurns: sql`${aiSession.reviewTurns} + 1` })
    .where(and(eq(aiSession.id, sessionId), lt(aiSession.reviewTurns, REVIEW_LIMITS.turnsPerSession)))
    .returning({ id: aiSession.id });
  if (took.length === 0) throw new ApiFailure("daily_limit", `This attempt has used its ${REVIEW_LIMITS.turnsPerSession} review turns. Start a new session to go again.`);
}
export type FollowUpsResponse = { questions: AskedFollowUp[] };

export async function missedFacts(deps: ReviewDeps, userId: string, body: z.infer<typeof MissedRequest>): Promise<MissedResponse> {
  const session = await getOwnSession(deps.db, userId, body.sessionId);
  // Showing this list ends Clarify: from now on asking earns nothing (src/review/clarify.ts), so the
  // list cannot be read first and then asked about for marks. Set once; later calls keep the first time.
  await deps.db.update(aiSession).set({ clarifyDoneAt: sql`now()` }).where(and(eq(aiSession.id, session.id), isNull(aiSession.clarifyDoneAt)));
  const asked = new Set(session.factsAsked);
  const missed = deps.content
    .hidden(session.scenarioId)
    .facts.filter((f) => f.matters && !asked.has(f.id))
    // Picked field by field so an answer can never ride along.
    .map((f) => ({ id: f.id, topic: f.topic, tag: f.tag, assume: f.assume ?? "State an assumption." }));
  return { missed };
}

export async function followUpQuestions(deps: ReviewDeps, userId: string, body: z.infer<typeof FollowUpsRequest>): Promise<FollowUpsResponse> {
  const session = await getOwnSession(deps.db, userId, body.sessionId);
  // The fallback questions name facts that matter, so they wait until Clarify is over.
  if (!session.clarifyDoneAt) throw new ApiFailure("too_early", "The interviewer's questions come after Clarify.");
  const scenario = deps.content.scenario(session.scenarioId);
  const hidden = deps.content.hidden(session.scenarioId);
  const attempt: Attempt = {};
  if (body.graph) {
    attempt.graph = body.graph;
    // Same seeds and budget as the grade, so the numbers quoted match what the grader sees.
    if (body.graph.nodes.length && scenario.grading !== "model") {
      await takeRun(deps, session.id);
      // An unfinished design (no client, nothing connected) may not run; its questions then come
      // from the design's shape and the fallbacks.
      try {
        attempt.runs = scenario.testCases.map((tc) => ({ label: tc.label, result: deps.sim.simulate(body.graph!, tc, { seed: tc.seed, maxRequests: SIM_LIMITS.server.maxRequests }) }));
      } catch {
        attempt.runs = [];
      }
    }
  }
  if (body.model && scenario.workload?.length) attempt.counts = countCosts(body.model, scenario.workload);
  return { questions: pickFollowUps(hidden.followUps, attempt) };
}

export const missedRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const { user } = await signedIn(req, ctx);
    return missedFacts(ctx.deps, user.id, await parseBody(req, MissedRequest));
  });

export const followUpsRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const { user } = await signedIn(req, ctx);
    return followUpQuestions(ctx.deps, user.id, await parseBody(req, FollowUpsRequest));
  });
