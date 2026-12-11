// GH-87: two hidden-data routes, both without a model call.
//   POST /api/clarify/missed {sessionId}           -> the facts that matter not yet asked, with the
//                                                     assumption to state instead (never the answer)
//   POST /api/followups {sessionId, graph?|model?}  -> 2-3 interviewer questions filled with this
//                                                     attempt's numbers (never the answer guide)
// Same session ownership as clarify: the caller must own the session, which a daily-limited
// /api/session started.
import { z } from "zod";
import { DataModel, DesignGraph, SIM_LIMITS, type FactTag } from "@/src/contracts";
import { countCosts } from "@/src/sim/counts";
import { pickFollowUps, type AskedFollowUp, type Attempt } from "@/src/scenario/followUps";
import { parseBody } from "@/src/auth/errors";
import type { ReviewDeps } from "./deps";
import { run, signedIn, type RouteCtx } from "./routes";
import { getOwnSession } from "./sessions";

export const MissedRequest = z.object({ sessionId: z.string() });
export type MissedFact = { id: string; topic: string; tag: FactTag; assume: string };
export type MissedResponse = { missed: MissedFact[] };

export const FollowUpsRequest = z.object({ sessionId: z.string(), graph: DesignGraph.optional(), model: DataModel.optional() });
export type FollowUpsResponse = { questions: AskedFollowUp[] };

export async function missedFacts(deps: ReviewDeps, userId: string, body: z.infer<typeof MissedRequest>): Promise<MissedResponse> {
  const session = await getOwnSession(deps.db, userId, body.sessionId);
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
  const scenario = deps.content.scenario(session.scenarioId);
  const hidden = deps.content.hidden(session.scenarioId);
  const attempt: Attempt = {};
  if (body.graph) {
    attempt.graph = body.graph;
    // Same seeds and budget as the grade, so the numbers quoted match what the grader sees.
    if (body.graph.nodes.length && scenario.grading !== "model") {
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
