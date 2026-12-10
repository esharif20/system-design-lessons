// /api/progress, signed in only: GET the mastery rows once a visit, POST a batch of attempts.
import type { SessionUser } from "@/src/auth";
import { ApiFailure, errorResponse, parseBody } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { readMastery, saveAttempts } from "./service";
import { ProgressRequest, type ProgressResponse } from "./types";

export type ProgressCtx = { db: () => Db; getUser: (h: Headers) => Promise<SessionUser | null> };

async function run(req: Request, ctx: ProgressCtx, f: (userId: string) => Promise<ProgressResponse>): Promise<Response> {
  const headers = req.headers;
  try {
    const user = await ctx.getUser(headers);
    if (!user) throw new ApiFailure("auth_required", "Sign in with GitHub to keep your progress across devices.");
    return Response.json(await f(user.id));
  } catch (e) {
    return errorResponse(e);
  }
}

export const readProgressRoute = (req: Request, ctx: ProgressCtx) => run(req, ctx, async (id) => ({ mastery: await readMastery(ctx.db(), id) }));

export const saveProgressRoute = (req: Request, ctx: ProgressCtx) =>
  run(req, ctx, async (id) => ({ mastery: await saveAttempts(ctx.db(), id, (await parseBody(req, ProgressRequest)).attempts) }));
