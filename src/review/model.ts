// One budgeted structured call: reserve the worst case, run the model, settle the exact cost, and
// turn provider failures and malformed output into upstream_error.
import { generateText, NoObjectGeneratedError, Output, type LanguageModel } from "ai";
import type { z } from "zod";
import { ApiFailure } from "@/src/auth/errors";
import { withBudget, type LedgerDeps, type ReserveInput } from "@/src/budget/ledger";
import { approxTokens, worstCaseMicros, type Usage } from "@/src/budget/prices";

export type StructuredCall<T> = {
  model: { model: LanguageModel; id: string };
  purpose: ReserveInput["purpose"];
  userId: string;
  owner: boolean;
  instructions: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  perPersonDaily?: number; // see ReserveInput
};

export async function callStructured<T>(deps: LedgerDeps, c: StructuredCall<T>): Promise<T> {
  // The schema travels with the prompt as JSON, so allow for it in the reservation.
  const promptTokens = approxTokens(c.instructions + c.prompt) + 500;
  return withBudget(
    deps,
    { userId: c.userId, owner: c.owner, purpose: c.purpose, model: c.model.id, worstCaseMicros: worstCaseMicros(c.model.id, { promptTokens, maxOutputTokens: c.maxOutputTokens }), perPersonDaily: c.perPersonDaily },
    async (track) => {
      try {
        const r = await generateText({
          model: c.model.model,
          instructions: c.instructions,
          prompt: c.prompt,
          output: Output.object({ schema: c.schema }),
          maxOutputTokens: c.maxOutputTokens,
          maxRetries: 1,
        });
        track(r.usage as Usage);
        return r.output;
      } catch (e) {
        if (NoObjectGeneratedError.isInstance(e)) {
          if (e.usage) track(e.usage as Usage);
          throw new ApiFailure("upstream_error", "The model's answer didn't have the expected shape. Try again.");
        }
        if (e instanceof ApiFailure) throw e;
        console.error("model call failed", e);
        throw new ApiFailure("upstream_error", "The model didn't answer. Try again in a moment.");
      }
    },
  );
}
