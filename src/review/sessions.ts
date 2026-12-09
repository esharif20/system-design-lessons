// AI sessions: one attempt at a scenario, counted against the per-person daily limit.
import { randomUUID } from "node:crypto";
import { and, count, eq, sql } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import type { SessionUser } from "@/src/auth";
import type { SessionResponse } from "@/src/contracts";
import type { Db } from "@/src/db";
import { aiSession } from "@/src/db/schema";
import { BUDGET } from "@/src/budget/budget.config";
import { dayKey } from "@/src/budget/ledger";
import type { ContentSource } from "./deps";

type Deps = { db: Db; content: ContentSource; now?: () => Date; sessionsPerDay?: number };
export type AiSession = typeof aiSession.$inferSelect;

async function usedToday(db: Db, userId: string, day: string) {
  const [r] = await db.select({ n: count() }).from(aiSession).where(and(eq(aiSession.userId, userId), eq(aiSession.day, day)));
  return r.n;
}

export async function remainingToday(deps: { db: Db; now?: () => Date; sessionsPerDay?: number }, userId: string) {
  const limit = deps.sessionsPerDay ?? BUDGET.sessionsPerPersonPerDay;
  return Math.max(0, limit - (await usedToday(deps.db, userId, dayKey(deps.now?.() ?? new Date()))));
}

// Counting and inserting happen under a per-person lock so two tabs cannot both take the last
// session. The owner is not limited: the limit protects the budget from the public.
export async function startSession(deps: Deps, user: SessionUser, owner: boolean, scenarioId: string): Promise<SessionResponse> {
  deps.content.scenario(scenarioId); // not_found for an unknown scenario
  const limit = deps.sessionsPerDay ?? BUDGET.sessionsPerPersonPerDay;
  const day = dayKey(deps.now?.() ?? new Date());
  return deps.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`ai_session:${user.id}`}))`);
    const used = await usedToday(tx as unknown as Db, user.id, day);
    if (!owner && used >= limit) {
      throw new ApiFailure("daily_limit", `You've used your ${limit} AI sessions for today. They reset at midnight UTC.`);
    }
    const id = randomUUID();
    await tx.insert(aiSession).values({ id, userId: user.id, scenarioId, day, createdAt: deps.now?.() });
    return { sessionId: id, remainingToday: Math.max(0, limit - used - 1) };
  });
}

// The session, if it belongs to this person. Someone else's id is not_found, not owner_only: it
// should not reveal that the session exists.
export async function getOwnSession(db: Db, userId: string, sessionId: string): Promise<AiSession> {
  const [s] = await db.select().from(aiSession).where(and(eq(aiSession.id, sessionId), eq(aiSession.userId, userId)));
  if (!s) throw new ApiFailure("not_found", "No such session.");
  return s;
}

export async function getSubmittedSession(db: Db, userId: string, sessionId: string): Promise<AiSession> {
  const s = await getOwnSession(db, userId, sessionId);
  if (!s.submittedAt) throw new ApiFailure("bad_request", "Submit your design first. The reviewer gives no answers before you've had a go.");
  return s;
}
