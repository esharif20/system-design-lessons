// POST: the reference solutions with their names, for a session that has submitted. This is the only
// place titles and explanations leave the server, so the reveal cannot happen early.
import { z } from "zod";
import { loadScenario } from "@/src/content";
import { ApiFailure, parseBody } from "@/src/auth/errors";
import { run, signedIn } from "@/src/review/routes";
import { serverCtx } from "@/src/review/server";
import { getSubmittedSession } from "@/src/review/sessions";

const Body = z.object({ sessionId: z.string() });

export const POST = (req: Request, { params }: { params: Promise<{ book: string; chapter: string; scenario: string }> }) =>
  run(async () => {
    const ctx = serverCtx();
    const { user } = await signedIn(req, ctx);
    const { sessionId } = await parseBody(req, Body);
    const { book, chapter, scenario } = await params;
    const session = await getSubmittedSession(ctx.deps.db, user.id, sessionId);
    const id = `${book}.${Number(chapter.replace(/^ch0*/, ""))}.${scenario}`;
    if (session.scenarioId !== id) throw new ApiFailure("not_found", "No such session.");
    return { references: loadScenario(id).referenceSolutions };
  });
