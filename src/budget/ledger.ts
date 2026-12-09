// The spend ledger: reserve the worst case before a model call, settle the exact cost after it.
import { randomUUID } from "node:crypto";
import { and, eq, lt, ne, sql } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";
import { checkAlerts, type Mailer } from "./alerts";
import { BUDGET, type BudgetLimits } from "./budget.config";
import { costMicros, type Usage } from "./prices";
import { spendMicros } from "./spend";

export { dayKey, monthKey, spendMicros } from "./spend";

export type ReserveInput = {
  userId: string | null;
  owner: boolean;
  // "ingest" is the owner's book-index CLI (src/rag): exempt from the daily cap (it has its own
  // --max-gbp), held to the monthly cap even for the owner, never swept as an orphan.
  purpose: "clarify" | "review" | "grade" | "ask" | "ingest";
  model: string;
  worstCaseMicros: number;
};
export type LedgerDeps = { db: Db; mailer: Mailer; now?: () => Date; limits?: BudgetLimits; alertTimeoutMs?: number };

// One lock for the whole ledger: every reservation reads the totals and inserts under it, so two
// requests can never both see room for one. Reservations are rare (a few a minute at most), so a
// global lock costs nothing. The lock is only enough under READ COMMITTED, where the totals read
// after the lock wait takes a fresh snapshot; stricter levels snapshot at the first statement.
const LEDGER_LOCK = 7_007_001;

// Longer than any function can run on Vercel Hobby (300 s), so a reservation this old belongs to a
// call that was killed before it could settle. Ingest rows are exempt: a batch job can run for hours,
// and an ingest killed before settling keeps counting at its reserved amount, which is its cap.
const ORPHAN_AFTER_MS = 10 * 60_000;

// Admits the call or throws ApiFailure: budget_exhausted at the monthly cap, global_cap at the daily
// cap. The owner is exempt from the monthly cap only (ADR 0007); the £1 daily cap holds for everyone
// except a book ingest, which is held to the monthly cap instead.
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
        .where(and(eq(ledger.status, "reserved"), ne(ledger.purpose, "ingest"), lt(ledger.createdAt, new Date(now.getTime() - ORPHAN_AFTER_MS))));
      const spent = await spendMicros(tx, now);
      const ingest = input.purpose === "ingest";
      if ((ingest || !input.owner) && spent.month + worst > limits.monthlyCapMicros) return { refused: "budget_exhausted" as const };
      if (!ingest && spent.day + worst > limits.dailyCapMicros) return { refused: "global_cap" as const };
      const id = randomUUID();
      await tx.insert(ledger).values({ id, userId: input.userId, purpose: input.purpose, model: input.model, reservedMicros: worst, createdAt: now });
      return { id };
    },
    { isolationLevel: "read committed" },
  );

  if ("refused" in outcome) {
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
