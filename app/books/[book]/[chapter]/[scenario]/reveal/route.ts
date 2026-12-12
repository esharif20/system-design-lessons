// POST: the reference solutions with their names. Signed out: public data, the page gates it behind
// Submit. With a sessionId: the session must be the caller's own and submitted.
import { z } from "zod";
import { parseBody } from "@/src/auth/errors";
import { loadScenario } from "@/src/content";
import { run } from "@/src/review/routes";
import { serverCtx } from "@/src/review/server";
import { getSubmittedSession } from "@/src/review/sessions";
import { reveal, revealId } from "@/src/scenario/reveal";

const Body = z.object({ sessionId: z.string().optional() });

export const POST = (req: Request, { params }: { params: Promise<{ book: string; chapter: string; scenario: string }> }) =>
  run(async () => {
    const { sessionId } = await parseBody(req, Body);
    const { book, chapter, scenario } = await params;
    const id = revealId(book, chapter, scenario);
    const ctx = serverCtx();
    const user = sessionId ? await ctx.getUser(req.headers) : null;
    return reveal({ userId: user?.id ?? null, scenario: loadScenario, submittedSession: (u, s) => getSubmittedSession(ctx.deps.db, u, s) }, id, sessionId);
  });
