// The attempt. Once submitted the design is fixed: the review and grade read this copy.
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { ApiFailure } from "@/src/auth/errors";
import type { SubmitRequest } from "@/src/contracts";
import type { Db } from "@/src/db";
import { aiSession } from "@/src/db/schema";
import { getOwnSession } from "./sessions";

export async function submit(db: Db, userId: string, body: z.infer<typeof SubmitRequest>, now = new Date()): Promise<{ submitted: true }> {
  await getOwnSession(db, userId, body.sessionId);
  const done = await db
    .update(aiSession)
    .set({ graph: body.graph, notesMd: body.notesMd, estimates: body.estimates, submittedAt: now })
    .where(and(eq(aiSession.id, body.sessionId), isNull(aiSession.submittedAt)))
    .returning({ id: aiSession.id });
  if (done.length === 0) throw new ApiFailure("bad_request", "This session has already been submitted.");
  return { submitted: true };
}
