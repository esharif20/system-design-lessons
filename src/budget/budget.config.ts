// Spending limits and model prices. Change a number here and push: it redeploys (docs/costs.md, ADR 0007).
import { USD_PER_GBP } from "@/src/contracts";

export const gbpToMicros = (gbp: number) => Math.round(gbp * USD_PER_GBP * 1_000_000);

export const BUDGET = {
  monthlyCapMicros: gbpToMicros(6), // owner, 10 Dec 2026: £6 a month (lowered from £7) for the whole site (Vercel and Neon are £0 on free plans)
  dailyCapMicros: gbpToMicros(0.5), // all users together, per UTC day, so one busy day cannot spend the month
  sessionsPerPersonPerDay: 3,
  alertThresholds: [50, 80, 100], // percent of the monthly cap, one email each per month
} as const;
// Who may start an AI session. "owner" for the first deploy (docs/design.md); switch to "signed_in"
// once the ledger, caps and alert emails are live in production.
export const AI_ACCESS: "owner" | "signed_in" = "owner";

// Reviewer limits per session and per reply (docs/costs.md assumes 25 turns a session).
export const REVIEW_LIMITS = { turnsPerSession: 25, simulationsPerTurn: 3, factsPerTurn: 2 } as const;

export type BudgetLimits = { [K in Exclude<keyof typeof BUDGET, "sessionsPerPersonPerDay">]: K extends "alertThresholds" ? readonly number[] : number };

export const MODELS = {
  reviewer: "claude-haiku-5-5",
  grader: "gemini-3.1-flash-lite",
} as const;

// US dollars per million tokens. `longContext` applies to the whole request when its prompt
// (cache reads and writes included) is over `longContextAbove` tokens.
export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type ModelPrice = Price & { longContextAbove?: number; longContext?: Price };

export const PRICES: Record<string, ModelPrice> = {
  // https://platform.claude.com/docs/en/about-claude/pricing (checked 9 December 2026). Cache
  // writes at the 5-minute rate, 1.25x input; we never ask for the 1-hour cache.
  "claude-haiku-5-5": {
    input: 0.1,
    output: 0.5,
    cacheRead: 0.01,
    cacheWrite: 0.125,
    longContextAbove: 100_000,
    longContext: { input: 0.5, output: 2.5, cacheRead: 0.05, cacheWrite: 0.625 },
  },
  // https://ai.google.dev/gemini-api/docs/pricing (checked 9 December 2026): $0.25 in, $1.50 out.
  // Cache reads and writes were not on the checked page; they are billed here at the full input
  // rate, which can only overstate the cost. We send no explicit cache requests to Gemini.
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5, cacheRead: 0.25, cacheWrite: 0.25 },
  // Embeddings through the batch API, $0.10 per 1M input tokens (ADR 0006, docs/costs.md). There is
  // no output to bill and no cache.
  "gemini-embedding-2": { input: 0.1, output: 0, cacheRead: 0.1, cacheWrite: 0.1 },
  // The same model called online, one query at a time (Ask the book): $0.20 per 1M input tokens
  // (https://ai.google.dev/gemini-api/docs/pricing, checked 9 December 2026). Ledger rows name it so.
  "gemini-embedding-2-online": { input: 0.2, output: 0, cacheRead: 0.2, cacheWrite: 0.2 },
  // Gemini File Search indexes with this model by default, at its standard rate (same page): the
  // managed baseline in the retrieval evals (GH-32). Storage and query embeddings are free.
  "gemini-embedding-001": { input: 0.15, output: 0, cacheRead: 0.15, cacheWrite: 0.15 },
};
