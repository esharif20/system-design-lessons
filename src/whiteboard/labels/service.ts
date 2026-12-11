// The label call behind /api/labels (owner, 11 Dec 2026): one small Haiku call that places drawing
// labels the dictionary cannot, chosen only from our component types or "note". Like the practice
// tutor (GH-67) it goes through the ledger, so the daily and monthly caps hold, and a person has a
// daily number of calls of their own. The page caches answers per label, so repeats cost nothing.
import type { ReviewDeps } from "@/src/review/deps";
import { callStructured } from "@/src/review/model";
import { LabelReply, type LabelRequest } from "../read/ai";
import { LABEL_INSTRUCTIONS, LABEL_TOKENS } from "./prompt";

// Calls a person may make in a UTC day. A board needs one call, and one more after each new label
// (each call is about 0.03p measured, docs/costs.md), so this is generous for drawing and small for abuse.
export const LABEL_LIMITS = { callsPerPersonPerDay: 30 } as const;

export type LabelDeps = Pick<ReviewDeps, "db" | "mailer" | "now" | "limits" | "alertTimeoutMs" | "models"> & { callsPerDay?: number };

export async function placeLabels(deps: LabelDeps, userId: string, owner: boolean, req: LabelRequest): Promise<LabelReply> {
  const out = await callStructured(deps, {
    model: deps.models.reviewer,
    purpose: "labels",
    userId,
    owner,
    instructions: LABEL_INSTRUCTIONS,
    prompt: JSON.stringify({ labels: req.items }),
    schema: LabelReply,
    maxOutputTokens: LABEL_TOKENS,
    // Counted under the ledger's lock, so a burst of requests cannot all pass the check.
    perPersonDaily: deps.callsPerDay ?? LABEL_LIMITS.callsPerPersonPerDay,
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
