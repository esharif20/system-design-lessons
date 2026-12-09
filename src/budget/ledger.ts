// The spend ledger: reserve the worst case before a model call, settle the exact cost after it.
import { randomUUID } from "node:crypto";
import { and, eq, gte, sql } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";
import { checkAlerts, type Mailer } from "./alerts";
import { BUDGET, type BudgetLimits } from "./budget.config";
import { costMicros, type Usage } from "./prices";

export const monthKey = (d: Date) => d.toISOString().slice(0, 7);
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const dayStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// Open reservations count at their reserved amount, settled rows at their cost.
const amount = sql<number>`case when ${ledger.status} = 'settled' then ${ledger.costMicros} else ${ledger.reservedMicros} end`;

export async function spendMicros(db: Db, now: Date): Promise<{ month: number; day: number }> {
  const [row] = await db
    .select({
      month: sql<string>`coalesce(sum(${amount}), 0)`,
      day: sql<string>`coalesce(sum(${amount}) filter (where ${ledger.createdAt} >= ${dayStart(now)}), 0)`,
    })
    .from(ledger)
    .where(gte(ledger.createdAt, monthStart(now)));
  return { month: Number(row.month), day: Number(row.day) };
}

export type ReserveInput = {
  userId: string | null;
  owner: boolean;
  purpose: "clarify" | "review" | "grade";
  model: string;
  worstCaseMicros: number;
};
export type LedgerDeps = { db: Db; mailer: Mailer; now?: () => Date; limits?: BudgetLimits };

// One lock for the whole ledger: every reservation reads the totals and inserts under it, so two
// requests can never both see room for one. Reservations are rare (a few a minute at most), so a
// global lock costs nothing.
const LEDGER_LOCK = 7_007_001;

// Admits the call or throws ApiFailure: budget_exhausted at the monthly cap, global_cap at the daily
// cap. The owner passes both; their spending is capped by the provider spend limits instead.
export async function reserve(deps: LedgerDeps, input: ReserveInput): Promise<{ id: string }> {
  const now = deps.now?.() ?? new Date();
  const limits = deps.limits ?? BUDGET;
  const worst = Math.ceil(input.worstCaseMicros);
  if (!Number.isFinite(worst) || worst < 0) throw new Error(`bad worst case: ${input.worstCaseMicros}`);

  const outcome = await deps.db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LEDGER_LOCK})`);
    const spent = await spendMicros(tx as unknown as Db, now);
    if (!input.owner) {
      if (spent.month + worst > limits.monthlyCapMicros) return { refused: "budget_exhausted" as const };
      if (spent.day + worst > limits.dailyCapMicros) return { refused: "global_cap" as const };
    }
    const id = randomUUID();
    await tx.insert(ledger).values({ id, userId: input.userId, purpose: input.purpose, model: input.model, reservedMicros: worst, createdAt: now });
    return { id };
  });

  if ("refused" in outcome) {
    if (outcome.refused === "budget_exhausted") {
      await checkAlerts(deps.db, deps.mailer, limits, now, true);
      throw new ApiFailure("budget_exhausted", "This month's AI budget is used up. The AI features are off until next month.");
    }
    throw new ApiFailure("global_cap", "Today's AI budget is used up. Try again tomorrow.");
  }
  await checkAlerts(deps.db, deps.mailer, limits, now);
  return { id: outcome.id };
}

// Replaces the reservation with the exact cost (null usage: the call never ran, cost 0). Settling
// twice is an error: the second call would hide a bug in the caller.
export async function settle(deps: LedgerDeps, reservationId: string, usage: Usage | Usage[] | null): Promise<{ costMicros: number }> {
  const [row] = await deps.db.select().from(ledger).where(eq(ledger.id, reservationId));
  if (!row) throw new Error(`unknown reservation ${reservationId}`);
  const cost = usage ? costMicros(row.model, usage) : 0;
  const now = deps.now?.() ?? new Date();
  const updated = await deps.db
    .update(ledger)
    .set({ status: "settled", costMicros: cost, usage: usage ?? null, settledAt: now })
    .where(and(eq(ledger.id, reservationId), eq(ledger.status, "reserved")))
    .returning({ id: ledger.id });
  if (updated.length === 0) throw new Error(`reservation ${reservationId} is already settled`);
  // A cost above the reservation (a provider counting more than max tokens) can cross a threshold.
  await checkAlerts(deps.db, deps.mailer, deps.limits ?? BUDGET, now);
  return { costMicros: cost };
}

// Reserve, run, settle. The call reports usage through `track` as soon as the model answers, so a
// failure after that (bad structured output, say) still settles what the provider billed. A call
// that fails before any usage is reported settles at 0.
export async function withBudget<T>(
  deps: LedgerDeps,
  input: ReserveInput,
  call: (track: (usage: Usage | Usage[]) => void) => Promise<T>,
): Promise<T> {
  const { id } = await reserve(deps, input);
  let usage: Usage | Usage[] | null = null;
  try {
    return await call((u) => {
      usage = u;
    });
  } finally {
    await settle(deps, id, usage);
  }
}
