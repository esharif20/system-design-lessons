// Route logic for /api/tutor, like src/review/routes.ts: parse with the contract, check sign-in and
// the owner-only switch, call one service, map ApiFailure to its status.
import { AI_ACCESS } from "@/src/budget/budget.config";
import { ApiFailure, parseBody } from "@/src/auth/errors";
import { TutorExplainRequest, TutorHintRequest, TutorStartRequest } from "@/src/contracts";
import { run, signedIn, type RouteCtx } from "@/src/review/routes";
import { explain, hint, startTutor, type TutorDeps } from "./tutor";

export type TutorCtx = Omit<RouteCtx, "deps"> & { deps: TutorDeps };

// Every tutor call checks the switch, not only the start: a session started for a scenario review
// must not open the tutor to someone the switch keeps out.
async function admitted(req: Request, ctx: TutorCtx) {
  const who = await signedIn(req, ctx as RouteCtx);
  if ((ctx.aiAccess ?? AI_ACCESS) === "owner" && !who.owner) throw new ApiFailure("owner_only", "The tutor is open to the site owner only for now.");
  return who;
}

export const tutorStartRoute = (req: Request, ctx: TutorCtx) =>
  run(async () => {
    const { user, owner } = await admitted(req, ctx);
    return startTutor(ctx.deps, user, owner, (await parseBody(req, TutorStartRequest)).problemId);
  });

export const tutorHintRoute = (req: Request, ctx: TutorCtx) =>
  run(async () => {
    const { user, owner } = await admitted(req, ctx);
    // `source` is for the eval script and logs, not the page.
    const { source: _source, ...res } = await hint(ctx.deps, user.id, owner, await parseBody(req, TutorHintRequest));
    return res;
  });

export const tutorExplainRoute = (req: Request, ctx: TutorCtx) =>
  run(async () => {
    const { user, owner } = await admitted(req, ctx);
    return explain(ctx.deps, user.id, owner, await parseBody(req, TutorExplainRequest));
  });
