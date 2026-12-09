// Route logic for the AI routes, separate from app/api so tests can pass their own dependencies and
// user lookup. Each handler parses with the contract schema, calls one service, and maps ApiFailure
// to its status.
import { isOwner, type SessionUser } from "@/src/auth";
import { AI_ACCESS } from "@/src/budget/budget.config";
import { ApiFailure, errorResponse, parseBody } from "@/src/auth/errors";
import { ClarifyRequest, EstimateRequest, ReviewRequest, SessionRequest, SubmitRequest } from "@/src/contracts";
import { clarify } from "./clarify";
import type { ReviewDeps } from "./deps";
import { checkEstimates } from "./estimate";
import { reviewTurn } from "./reviewer";
import { startSession } from "./sessions";
import { submit } from "./submit";

export type RouteCtx = { deps: ReviewDeps; getUser: (h: Headers) => Promise<SessionUser | null>; ownerGithubId?: string; aiAccess?: typeof AI_ACCESS };

async function signedIn(req: Request, ctx: RouteCtx) {
  const user = await ctx.getUser(req.headers);
  if (!user) throw new ApiFailure("auth_required", "Sign in with GitHub to use the AI features.");
  return { user, owner: isOwner(user, ctx.ownerGithubId ?? process.env.OWNER_GITHUB_ID) };
}

const run = async (f: () => Promise<unknown>) => {
  try {
    return Response.json(await f());
  } catch (e) {
    return errorResponse(e);
  }
};

export const estimateRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const body = await parseBody(req, EstimateRequest);
    return checkEstimates(ctx.deps.content.hidden(body.scenarioId), body.values);
  });

export const sessionRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const { user, owner } = await signedIn(req, ctx);
    // Every AI call needs a session, so this is the one place the owner-only switch is checked.
    if ((ctx.aiAccess ?? AI_ACCESS) === "owner" && !owner) throw new ApiFailure("owner_only", "AI review is open to the site owner only for now.");
    const body = await parseBody(req, SessionRequest);
    return startSession(ctx.deps, user, owner, body.scenarioId);
  });

export const clarifyRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const { user, owner } = await signedIn(req, ctx);
    return clarify(ctx.deps, user.id, owner, await parseBody(req, ClarifyRequest));
  });

export const submitRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const { user } = await signedIn(req, ctx);
    return submit(ctx.deps.db, user.id, await parseBody(req, SubmitRequest), ctx.deps.now?.());
  });

// Streams on success; errors before the stream starts are JSON like every other route.
export async function reviewRoute(req: Request, ctx: RouteCtx): Promise<Response> {
  try {
    const { user, owner } = await signedIn(req, ctx);
    return await reviewTurn(ctx.deps, user.id, owner, await parseBody(req, ReviewRequest), req.signal);
  } catch (e) {
    return errorResponse(e);
  }
}

export { signedIn, run };
