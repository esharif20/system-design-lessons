// Exact cost of a call from the provider's usage fields, and the worst case to reserve before it.
import { PRICES, type ModelPrice, type Price } from "./budget.config";

// The AI SDK's LanguageModelUsage, reduced to the fields that are billed.
export type Usage = {
  inputTokens: number | undefined; // all prompt tokens, cached or not
  outputTokens: number | undefined; // reasoning included
  inputTokenDetails?: { noCacheTokens?: number | undefined; cacheReadTokens?: number | undefined; cacheWriteTokens?: number | undefined };
};

export function priceOf(model: string): ModelPrice {
  const p = PRICES[model];
  if (!p) throw new Error(`no price for model ${model}`);
  return p;
}

const rateFor = (p: ModelPrice, promptTokens: number): Price =>
  p.longContext && p.longContextAbove !== undefined && promptTokens > p.longContextAbove ? p.longContext : p;

// $/1M tokens x tokens = microdollars, so no unit conversion is needed. Rounded up per request so
// the ledger never undercounts. Pass one usage per step: the long-context step is per request.
export function costMicros(model: string, usage: Usage | Usage[]): number {
  const p = priceOf(model);
  let total = 0;
  for (const u of Array.isArray(usage) ? usage : [usage]) {
    const input = u.inputTokens ?? 0;
    const cacheRead = u.inputTokenDetails?.cacheReadTokens ?? 0;
    const cacheWrite = u.inputTokenDetails?.cacheWriteTokens ?? 0;
    const noCache = u.inputTokenDetails?.noCacheTokens ?? Math.max(0, input - cacheRead - cacheWrite);
    const r = rateFor(p, Math.max(input, noCache + cacheRead + cacheWrite));
    total += Math.ceil(noCache * r.input + cacheRead * r.cacheRead + cacheWrite * r.cacheWrite + (u.outputTokens ?? 0) * r.output);
  }
  return total;
}

// Every prompt token at the dearest input rate and the full max output. For one request: a tool loop
// reserves each step from that step's own prompt, which grows, and may cross the long-context line.
export function worstCaseMicros(model: string, o: { promptTokens: number; maxOutputTokens: number }): number {
  const r = rateFor(priceOf(model), o.promptTokens);
  return Math.ceil(o.promptTokens * Math.max(r.input, r.cacheWrite, r.cacheRead) + o.maxOutputTokens * r.output);
}

// A rough token count for budgeting before a call. English runs at about 4 characters a token; dividing
// by 3 errs high, because a reservation must not undershoot.
export const approxTokens = (text: string) => Math.ceil(text.length / 3);
