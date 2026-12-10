// The attempt. Once submitted the design is fixed: the review and grade read this copy.
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { ApiFailure } from "@/src/auth/errors";
import type { SubmitRequest } from "@/src/contracts";
import type { Db } from "@/src/db";
import { aiSession } from "@/src/db/schema";
import { getOwnSession } from "./sessions";

// Notes are kept only for nodes in the submitted graph: a note for a deleted node has nothing to sit beside.
function notesForNodes(body: z.infer<typeof SubmitRequest>): Record<string, string> {
  const ids = new Set(body.graph.nodes.map((n) => n.id));
  return Object.fromEntries(Object.entries(body.componentNotes).filter(([id]) => ids.has(id)));
}

export async function submit(db: Db, userId: string, body: z.infer<typeof SubmitRequest>, now = new Date()): Promise<{ submitted: true }> {
  await getOwnSession(db, userId, body.sessionId);
  const done = await db
    .update(aiSession)
    .set({ graph: body.graph, dataModel: body.dataModel ?? null, notesMd: body.notesMd, componentNotes: notesForNodes(body), estimates: body.estimates, submittedAt: now })
    .where(and(eq(aiSession.id, body.sessionId), isNull(aiSession.submittedAt)))
    .returning({ id: aiSession.id });
  if (done.length === 0) throw new ApiFailure("bad_request", "This session has already been submitted.");
  return { submitted: true };
}
