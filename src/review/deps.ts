// What the review services need, passed in so tests can use PGlite, mock models, a fake clock and a
// simulator. serverDeps() builds the real set for route handlers.
import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import type { ScenarioHidden, ScenarioPublic, SimEngine } from "@/src/contracts";
import { getDb } from "@/src/db";
import { resendMailer } from "@/src/budget/alerts";
import { MODELS } from "@/src/budget/budget.config";
import type { LedgerDeps } from "@/src/budget/ledger";
import { ApiFailure } from "@/src/auth/errors";
import { engine as simEngine } from "@/src/sim";

export type ContentSource = { scenario(id: string): ScenarioPublic; hidden(id: string): ScenarioHidden };

export type ReviewDeps = LedgerDeps & {
  content: ContentSource;
  sim: SimEngine;
  models: { reviewer: { model: LanguageModel; id: string }; grader: { model: LanguageModel; id: string } };
  random?: () => number; // answer-order shuffling in the grader
};

// A missing or malformed scenario id is the caller's mistake, not a server fault.
export function contentFromDisk(): ContentSource {
  const wrap = <T>(f: (id: string) => T) => (id: string) => {
    try {
      return f(id);
    } catch {
      throw new ApiFailure("not_found", `No scenario ${id}.`);
    }
  };
  return { scenario: wrap(loadScenario), hidden: wrap(loadHidden) };
}

let deps: ReviewDeps | undefined;
export function serverDeps(): ReviewDeps {
  if (deps) return deps;
  const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const google = createGoogle({ apiKey: process.env.GEMINI_API_KEY });
  deps = {
    db: getDb(),
    mailer: resendMailer(),
    content: contentFromDisk(),
    sim: simEngine,
    models: {
      reviewer: { model: anthropic(MODELS.reviewer), id: MODELS.reviewer },
      grader: { model: google(MODELS.grader), id: MODELS.grader },
    },
  };
  return deps;
}
