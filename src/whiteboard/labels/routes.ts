// Route logic for /api/labels, like src/tutor/routes.ts: sign-in, the owner-only switch, one service.
import { AI_ACCESS } from "@/src/budget/budget.config";
import { ApiFailure, parseBody } from "@/src/auth/errors";
import { run, signedIn, type RouteCtx } from "@/src/review/routes";
import { LabelRequest } from "../read/ai";
import { placeLabels, type LabelDeps } from "./service";

export type LabelCtx = Omit<RouteCtx, "deps"> & { deps: LabelDeps };

export const labelsRoute = (req: Request, ctx: LabelCtx) =>
  run(async () => {
    const { user, owner } = await signedIn(req, ctx as unknown as RouteCtx);
    if ((ctx.aiAccess ?? AI_ACCESS) === "owner" && !owner) throw new ApiFailure("owner_only", "Reading labels with AI is open to the site owner only for now.");
    return placeLabels(ctx.deps, user.id, owner, await parseBody(req, LabelRequest));
  });
