// Progress in Postgres: save a batch of attempts and move the mastery rows they touch; read mastery.
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/src/db";
import { attempt, mastery } from "@/src/db/schema";
import { knownAttempts } from "./items";
import { applyAttempts, byTime } from "./mastery";
import type { AttemptInput, Mastery, MasteryMap } from "./types";

type Row = typeof mastery.$inferSelect;
const fromRow = (r: Row): Mastery => ({ patternId: r.patternId, pKnown: r.pKnown, fsrs: r.fsrs, dueAt: r.dueAt.toISOString(), lastSeen: r.lastSeen.toISOString() });

export async function readMastery(db: Db, userId: string): Promise<Mastery[]> {
  return (await db.select().from(mastery).where(eq(mastery.userId, userId))).map(fromRow);
}

// Attempts already stored, and items that do not exist, are skipped without an error, so one stale
// entry cannot hold back the rest of a browser's queue.
export async function saveAttempts(db: Db, userId: string, input: AttemptInput[], now = new Date()): Promise<Mastery[]> {
  // A browser clock running ahead must not push reviews into the future.
  const attempts = byTime(knownAttempts(input).map((a) => ({ ...a, createdAt: new Date(Math.min(Date.parse(a.createdAt), now.getTime())).toISOString() })));
  if (!attempts.length) return [];
  return db.transaction(async (tx) => {
    // One batch at a time per person: two tabs must not both update the same row from the same start.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);

    const items = [...new Set(attempts.map((a) => a.itemId))];
    const failedLast = new Map<string, boolean>();
    for (const itemId of items) {
      const [last] = await tx
        .select({ passed: attempt.passed })
        .from(attempt)
        .where(and(eq(attempt.userId, userId), eq(attempt.itemId, itemId)))
        .orderBy(desc(attempt.createdAt))
        .limit(1);
      if (last) failedLast.set(itemId, !last.passed);
    }

    const stored = await tx
      .insert(attempt)
      .values(attempts.map((a) => ({ ...a, userId, createdAt: new Date(a.createdAt) })))
      .onConflictDoNothing()
      .returning({ id: attempt.id });
    const isNew = new Set(stored.map((r) => r.id));
    const fresh = attempts.filter((a) => isNew.has(a.id));

    const touched = [...new Set(fresh.flatMap((a) => a.patternIds))];
    if (!touched.length) return [];
    const rows = await tx.select().from(mastery).where(and(eq(mastery.userId, userId), inArray(mastery.patternId, touched)));
    const next: MasteryMap = applyAttempts(Object.fromEntries(rows.map((r) => [r.patternId, fromRow(r)])), fresh, failedLast);
    for (const p of touched) {
      const m = next[p];
      const values = { pKnown: m.pKnown, fsrs: m.fsrs, dueAt: new Date(m.dueAt), lastSeen: new Date(m.lastSeen) };
      await tx
        .insert(mastery)
        .values({ userId, patternId: p, ...values })
        .onConflictDoUpdate({ target: [mastery.userId, mastery.patternId], set: values });
    }
    return touched.map((p) => next[p]);
  });
}
