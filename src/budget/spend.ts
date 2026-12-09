// Spend totals and the UTC calendar keys the caps and alerts use. Separate from ledger.ts and
// alerts.ts so neither imports the other's internals.
import { gte, sql } from "drizzle-orm";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";

export const monthKey = (d: Date) => d.toISOString().slice(0, 7);
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);
export const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export const dayStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

// Open reservations count at their reserved amount, settled rows at their cost. The daily total leaves
// out the owner's offline jobs (purposes "ingest", "eval" and "search", OFFLINE_PURPOSES in ledger.ts): they are exempt from the
// daily cap, and one must not switch the app off for a day.
const amount = sql<number>`case when ${ledger.status} = 'settled' then ${ledger.costMicros} else ${ledger.reservedMicros} end`;

// Takes the transaction too: both share the query-builder surface used here.
export async function spendMicros(db: Pick<Db, "select">, now: Date): Promise<{ month: number; day: number }> {
  const [row] = await db
    .select({
      month: sql<string>`coalesce(sum(${amount}), 0)`,
      day: sql<string>`coalesce(sum(${amount}) filter (where ${ledger.createdAt} >= ${dayStart(now)} and ${ledger.purpose} not in ('ingest', 'eval', 'search')), 0)`,
    })
    .from(ledger)
    .where(gte(ledger.createdAt, monthStart(now)));
  return { month: Number(row.month), day: Number(row.day) };
}
