// Budget alerts by email, sent from the request that crosses a threshold so they arrive in seconds.
// The alert log's primary key (month, threshold) makes each one send once a month, even when two
// requests cross together.
import { and, eq } from "drizzle-orm";
import { Resend } from "resend";
import { formatGbp } from "@/src/contracts";
import type { Db } from "@/src/db";
import { alertLog } from "@/src/db/schema";
import type { BudgetLimits } from "./budget.config";
import { monthKey, spendMicros } from "./ledger";

export type Mailer = { send(msg: { subject: string; text: string }): Promise<void> };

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

// Sends any threshold the month's spend has reached and the log hasn't recorded. `exhausted` marks
// a refusal at the monthly cap: for everyone but the owner that is the 100% switch-off, even when
// the ledger stops just short of the cap.
export async function checkAlerts(db: Db, mailer: Mailer, limits: BudgetLimits, now: Date, exhausted = false): Promise<number[]> {
  const { month: spent } = await spendMicros(db, now);
  const pct = (spent / limits.monthlyCapMicros) * 100;
  const month = monthKey(now);
  const sent: number[] = [];
  for (const t of limits.alertThresholds) {
    if (pct < t && !(exhausted && t === 100)) continue;
    const claimed = await db.insert(alertLog).values({ month, threshold: t }).onConflictDoNothing().returning();
    if (claimed.length === 0) continue;
    try {
      await mailer.send({
        subject: t >= 100 ? `AI budget used up for ${month}: AI is off for everyone but you` : `AI budget at ${t}% for ${month}`,
        text: `Spent ${formatGbp(spent / 1e6)} of ${formatGbp(limits.monthlyCapMicros / 1e6)} this month (${pct.toFixed(1)}%).`,
      });
      sent.push(t);
    } catch (e) {
      // Free the slot so the next request retries the email; a lost alert is worse than a late one.
      await db.delete(alertLog).where(and(eq(alertLog.month, month), eq(alertLog.threshold, t)));
      console.error("budget alert failed", e);
    }
  }
  return sent;
}
