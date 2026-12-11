// The spend ledger: reserve the worst case before a model call, settle the exact cost after it.
import { randomUUID } from "node:crypto";
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";
import { checkAlerts, type Mailer } from "./alerts";
import { BUDGET, type BudgetLimits } from "./budget.config";
import { costMicros, type Usage } from "./prices";
import { dayStart, spendMicros } from "./spend";

export { dayKey, monthKey, spendMicros } from "./spend";

export type ReserveInput = {
  userId: string | null;
  owner: boolean;
  purpose: "clarify" | "review" | "grade" | "ask" | "tutor" | "labels"; // a book ingest uses admitIngest and recordIngest
  model: string;
  worstCaseMicros: number;
  // Calls of this purpose a person may make in a UTC day, counted under the ledger lock so parallel
  // requests cannot all pass (GH-99 review). The owner is not limited.
  perPersonDaily?: number;
};
export type LedgerDeps = { db: Db; mailer: Mailer; now?: () => Date; limits?: BudgetLimits; alertTimeoutMs?: number };

// One lock for the whole ledger: every reservation reads the totals and inserts under it, so two
// requests can never both see room for one. Reservations are rare (a few a minute at most), so a
// global lock costs nothing. The lock is only enough under READ COMMITTED, where the totals read
// after the lock wait takes a fresh snapshot; stricter levels snapshot at the first statement.
const LEDGER_LOCK = 7_007_001;

// Longer than any function can run on Vercel Hobby (300 s), so a reservation this old belongs to a
// call that was killed before it could settle.
const ORPHAN_AFTER_MS = 10 * 60_000;

// Admits the call or throws ApiFailure: daily_limit at a per-person limit, budget_exhausted at the
// monthly cap, global_cap at the daily cap. The owner is exempt from the monthly cap only (ADR 0007); the £1 daily cap holds for everyone.
export async function reserve(deps: LedgerDeps, input: ReserveInput): Promise<{ id: string }> {
  const now = deps.now?.() ?? new Date();
  const limits = deps.limits ?? BUDGET;
  const worst = Math.ceil(input.worstCaseMicros);
  if (!Number.isFinite(worst) || worst < 0) throw new Error(`bad worst case: ${input.worstCaseMicros}`);

  const outcome = await deps.db.transaction(
    async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${LEDGER_LOCK})`);
      // Orphans settle at their worst case: the provider may well have billed them.
      await tx
        .update(ledger)
        .set({ status: "settled", costMicros: sql`${ledger.reservedMicros}`, usage: { orphaned: true }, settledAt: now })
        .where(and(eq(ledger.status, "reserved"), lt(ledger.createdAt, new Date(now.getTime() - ORPHAN_AFTER_MS))));
      if (input.perPersonDaily !== undefined && input.userId && !input.owner) {
        const [mine] = await tx
          .select({ n: count() })
          .from(ledger)
          .where(and(eq(ledger.userId, input.userId), eq(ledger.purpose, input.purpose), gte(ledger.createdAt, dayStart(now))));
        if (mine.n >= input.perPersonDaily) return { refused: "daily_limit" as const };
      }
      const spent = await spendMicros(tx, now);
      if (!input.owner && spent.month + worst > limits.monthlyCapMicros) return { refused: "budget_exhausted" as const };
      if (spent.day + worst > limits.dailyCapMicros) return { refused: "global_cap" as const };
      const id = randomUUID();
      await tx.insert(ledger).values({ id, userId: input.userId, purpose: input.purpose, model: input.model, reservedMicros: worst, createdAt: now });
      return { id };
    },
    { isolationLevel: "read committed" },
  );

  if ("refused" in outcome) {
    if (outcome.refused === "daily_limit") throw new ApiFailure("daily_limit", `You've reached today's limit of ${input.perPersonDaily}. It resets at midnight UTC.`);
    if (outcome.refused === "budget_exhausted") {
      await checkAlerts(deps.db, deps.mailer, limits, now, true, deps.alertTimeoutMs);
      throw new ApiFailure("budget_exhausted", "This month's AI budget is used up. The AI features are off until next month.");
    }
    throw new ApiFailure("global_cap", "Today's AI budget is used up. Try again tomorrow.");
  }
  await checkAlerts(deps.db, deps.mailer, limits, now, false, deps.alertTimeoutMs);
  return { id: outcome.id };
}

// What a call cost: its usage, "reserved" when it was sent but its usage is unknown (a timeout or a
// cut stream may still be billed), or null when it provably never reached the provider.
export type Outcome = Usage | Usage[] | "reserved" | null;

// Replaces the reservation with the cost. Settling twice is an error: the second call would hide a
// bug in the caller.
export async function settle(deps: LedgerDeps, reservationId: string, outcome: Outcome): Promise<{ costMicros: number }> {
  const [row] = await deps.db.select().from(ledger).where(eq(ledger.id, reservationId));
  if (!row) throw new Error(`unknown reservation ${reservationId}`);
  const cost = outcome === "reserved" ? row.reservedMicros : outcome ? costMicros(row.model, outcome) : 0;
  const now = deps.now?.() ?? new Date();
  const updated = await deps.db
    .update(ledger)
    .set({ status: "settled", costMicros: cost, usage: outcome === "reserved" ? { unknown: true } : (outcome ?? null), settledAt: now })
    .where(and(eq(ledger.id, reservationId), eq(ledger.status, "reserved")))
    .returning({ id: ledger.id });
  if (updated.length === 0) throw new Error(`reservation ${reservationId} is already settled`);
  // A cost above the reservation (a provider counting more than max tokens) can cross a threshold.
  await checkAlerts(deps.db, deps.mailer, deps.limits ?? BUDGET, now, false, deps.alertTimeoutMs);
  return { costMicros: cost };
}

// Reserve, run, settle, for a call that finishes when its promise does (not a stream: a stream's
// usage arrives after the promise, so streams reserve and settle themselves). The call reports usage
// through `track` as soon as the model answers, so a failure after that (bad structured output, say)
// still settles what was billed. Without usage the call settles at its reserved worst case.
export async function withBudget<T>(
  deps: LedgerDeps,
  input: ReserveInput,
  call: (track: (usage: Usage | Usage[]) => void) => Promise<T>,
): Promise<T> {
  const { id } = await reserve(deps, input);
  let usage: Usage | Usage[] | null = null;
  let closed = false;
  try {
    return await call((u) => {
      if (closed) throw new Error("usage reported after settle: use reserve and settle for streams");
      usage = u;
    });
  } finally {
    closed = true;
    await settle(deps, id, usage ?? "reserved");
  }
}

// A book ingest (src/rag, the owner's local CLI) spends for minutes to hours across two models, so it
// does not hold a reservation: a killed run would leave one open. Instead it is admitted once against
// the monthly cap (the owner included, ADR 0007 rule for ingests; the daily cap does not apply, its
// own --max-gbp does), then writes one settled row per model and raises it as spend arrives. A killed
// run leaves its spend up to the last update and nothing reserved. Admission and spend are not one
// transaction: an app call in between can take the last of the month, which the owner accepts for a
// one-off CLI run.
// The same rules hold for the owner's retrieval eval and citation runs (src/rag/eval, src/rag/cite),
// recorded as "eval", and for the query embeddings of local searches (rag:ask, rag:mcp), as "search".
export const OFFLINE_PURPOSES = ["ingest", "eval", "search"] as const;
export type OfflinePurpose = (typeof OFFLINE_PURPOSES)[number];

export async function admitIngest(deps: LedgerDeps, input: { userId: string | null; worstCaseMicros: number }): Promise<void> {
  const now = deps.now?.() ?? new Date();
  const limits = deps.limits ?? BUDGET;
  const worst = Math.ceil(input.worstCaseMicros);
  if (!Number.isFinite(worst) || worst < 0) throw new Error(`bad worst case: ${input.worstCaseMicros}`);
  const spent = await deps.db.transaction(
    async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${LEDGER_LOCK})`);
      return spendMicros(tx, now);
    },
    { isolationLevel: "read committed" },
  );
  if (spent.month + worst > limits.monthlyCapMicros) {
    await checkAlerts(deps.db, deps.mailer, limits, now, true, deps.alertTimeoutMs);
    throw new ApiFailure("budget_exhausted", "This month's AI budget has no room for this ingest.");
  }
}

// Writes or raises the settled row for one model's spend in an ingest. Pass every usage so far for
// that model and the id returned by the first call.
export async function recordIngest(
  deps: LedgerDeps,
  input: { id?: string; userId: string | null; model: string; usage: Usage[]; purpose?: OfflinePurpose },
): Promise<{ id: string; costMicros: number }> {
  const now = deps.now?.() ?? new Date();
  const cost = input.usage.length ? costMicros(input.model, input.usage) : 0;
  if (!Number.isFinite(cost)) throw new Error(`the ${input.model} cost is not a number: check the usage counts`);
  const id = input.id ?? randomUUID();
  await deps.db
    .insert(ledger)
    .values({ id, userId: input.userId, purpose: input.purpose ?? "ingest", model: input.model, reservedMicros: cost, costMicros: cost, status: "settled", usage: { calls: input.usage.length }, createdAt: now, settledAt: now })
    .onConflictDoUpdate({ target: ledger.id, set: { reservedMicros: cost, costMicros: cost, usage: { calls: input.usage.length }, settledAt: now } });
  await checkAlerts(deps.db, deps.mailer, deps.limits ?? BUDGET, now, false, deps.alertTimeoutMs);
  return { id, costMicros: cost };
}

// One settled row that grows with each call of a long-lived local process (rag:mcp, rag:ask). Every
// write carries the whole total, so a failed write is healed by the next; the failure is still
// thrown to the caller of that add.
export function offlineMeter(deps: LedgerDeps, input: { userId: string | null; purpose: OfflinePurpose; model: string }) {
  const usage: Usage[] = [];
  let id: string | undefined;
  let chain: Promise<unknown> = Promise.resolve();
  return {
    add(u: Usage): Promise<void> {
      usage.push(u);
      const snapshot = [...usage];
      const write = chain.catch(() => {}).then(async () => {
        id = (await recordIngest(deps, { ...input, id, usage: snapshot })).id;
      });
      chain = write;
      return write;
    },
  };
}
