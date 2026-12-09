// Budget alerts by email, sent from the request that crosses a threshold so they arrive in seconds.
// The alert log's primary key (month, threshold) makes each one send once a month, even when two
// requests cross together. Alerts never fail or hold up the call that triggered them.
import { and, eq } from "drizzle-orm";
import { Resend } from "resend";
import { formatGbp } from "@/src/contracts";
import type { Db } from "@/src/db";
import { alertLog } from "@/src/db/schema";
import type { BudgetLimits } from "./budget.config";
import { monthKey, spendMicros } from "./spend";

export type Mailer = { send(msg: { subject: string; text: string }): Promise<void> };

export const ALERT_TIMEOUT_MS = 5_000;

// A refusal at the monthly cap counts as the 100% switch-off only when less than this share of the
// cap is left. Otherwise one large worst case refused at, say, 60% would send "used up" and spend the
// month's 100% alert while smaller calls still pass.
const EXHAUSTED_BELOW_SHARE = 0.02;

export function resendMailer(): Mailer {
  return {
    async send({ subject, text }) {
      const key = process.env.RESEND_API_KEY;
      const to = process.env.ALERT_EMAIL_TO;
      if (!key || !to) throw new Error("RESEND_API_KEY or ALERT_EMAIL_TO is not set");
      // Resend's shared sender delivers only to the account's own address, which is who alerts go to.
      const { error } = await new Resend(key).emails.send({ from: "Budget alerts <onboarding@resend.dev>", to, subject, text });
      if (error) throw new Error(`resend: ${error.message}`);
    },
  };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`alert email timed out after ${ms} ms`)), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

// Sends any threshold the month's spend (settled plus open reservations) has reached and the log
// hasn't recorded. `refusedAtCap` marks a refusal at the monthly cap.
async function sendDueAlerts(db: Db, mailer: Mailer, limits: BudgetLimits, now: Date, refusedAtCap: boolean, timeoutMs: number): Promise<number[]> {
  const { month: spent } = await spendMicros(db, now);
  const pct = (spent / limits.monthlyCapMicros) * 100;
  const exhausted = refusedAtCap && limits.monthlyCapMicros - spent < limits.monthlyCapMicros * EXHAUSTED_BELOW_SHARE;
  const month = monthKey(now);
  const sent: number[] = [];
  for (const t of limits.alertThresholds) {
    if (pct < t && !(exhausted && t === 100)) continue;
    const claimed = await db.insert(alertLog).values({ month, threshold: t }).onConflictDoNothing().returning();
    if (claimed.length === 0) continue;
    try {
      await withTimeout(
        mailer.send({
          subject: t >= 100 ? `AI budget used up for ${month}: AI is off for everyone but you` : `AI budget at ${t}% for ${month}`,
          text: `Spent or reserved ${formatGbp(spent / 1e6)} of ${formatGbp(limits.monthlyCapMicros / 1e6)} this month (${pct.toFixed(1)}%). Open reservations count at their worst case until they settle.`,
        }),
        timeoutMs,
      );
      sent.push(t);
    } catch (e) {
      // Free the slot so the next request retries the email; a lost alert is worse than a late one.
      await db.delete(alertLog).where(and(eq(alertLog.month, month), eq(alertLog.threshold, t)));
      console.error("budget alert failed", e);
    }
  }
  return sent;
}

// Never throws: a broken mailer or alert log is logged and the call goes on.
export async function checkAlerts(db: Db, mailer: Mailer, limits: BudgetLimits, now: Date, refusedAtCap = false, timeoutMs = ALERT_TIMEOUT_MS): Promise<number[]> {
  try {
    return await sendDueAlerts(db, mailer, limits, now, refusedAtCap, timeoutMs);
  } catch (e) {
    console.error("budget alerts failed", e);
    return [];
  }
}
