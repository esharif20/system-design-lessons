// The label call behind /api/labels (owner, 11 Dec 2026): one small Haiku call that places drawing
// labels the dictionary cannot, chosen only from our component types or "note". Like the practice
// tutor (GH-67) it goes through the ledger, so the daily and monthly caps hold, and a person has a
// daily number of calls of their own. The page caches answers per label, so repeats cost nothing.
import { and, count, eq, gte } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import { dayStart } from "@/src/budget/spend";
import { ledger } from "@/src/db/schema";
import type { ReviewDeps } from "@/src/review/deps";
import { callStructured } from "@/src/review/model";
import { LabelReply, type LabelRequest } from "../read/ai";
import { LABEL_INSTRUCTIONS, LABEL_TOKENS } from "./prompt";

// Calls a person may make in a UTC day. A board needs one call, and one more after each new label
// (each call is about 0.02p, docs/costs.md), so this is generous for drawing and small for abuse.
export const LABEL_LIMITS = { callsPerPersonPerDay: 30 } as const;

export type LabelDeps = Pick<ReviewDeps, "db" | "mailer" | "now" | "limits" | "alertTimeoutMs" | "models"> & { callsPerDay?: number };

// Calls this person has made today, counted from the ledger (reserved or settled).
async function callsToday(deps: LabelDeps, userId: string) {
  const [r] = await deps.db
    .select({ n: count() })
    .from(ledger)
    .where(and(eq(ledger.userId, userId), eq(ledger.purpose, "labels"), gte(ledger.createdAt, dayStart(deps.now?.() ?? new Date()))));
  return r.n;
}

export async function placeLabels(deps: LabelDeps, userId: string, owner: boolean, req: LabelRequest): Promise<LabelReply> {
  const limit = deps.callsPerDay ?? LABEL_LIMITS.callsPerPersonPerDay;
  // Two tabs racing can each pass this check once: at most one call over, which the global caps
  // still bound. The owner is not limited, as with sessions.
  if (!owner && (await callsToday(deps, userId)) >= limit) {
    throw new ApiFailure("daily_limit", `You've used today's ${limit} label readings. They reset at midnight UTC.`);
  }
  const out = await callStructured(deps, {
    model: deps.models.reviewer,
    purpose: "labels",
    userId,
    owner,
    instructions: LABEL_INSTRUCTIONS,
    prompt: JSON.stringify({ labels: req.items }),
    schema: LabelReply,
    maxOutputTokens: LABEL_TOKENS,
  });
  // Only answers to labels asked about, one each, in the order asked.
  const byLabel = new Map(out.answers.map((a) => [a.label.trim().toLowerCase(), a]));
  return {
    answers: req.items.flatMap((i) => {
      const a = byLabel.get(i.label.trim().toLowerCase());
      return a ? [{ ...a, label: i.label, reason: a.reason.trim() }] : [];
    }),
  };
}
