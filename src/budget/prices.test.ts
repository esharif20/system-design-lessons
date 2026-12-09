import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BUDGET, gbpToMicros, PRICES } from "./budget.config";
import { approxTokens, costMicros, worstCaseMicros } from "./prices";

describe("budget config", () => {
  it("holds the caps from docs/costs.md in microdollars", () => {
    expect(BUDGET.monthlyCapMicros).toBe(39_150_000); // £30 at $1.305
    expect(BUDGET.dailyCapMicros).toBe(1_305_000); // £1
    expect(BUDGET.sessionsPerPersonPerDay).toBe(3);
    expect(BUDGET.alertThresholds).toEqual([50, 80, 100]);
    expect(gbpToMicros(0.5)).toBe(652_500);
  });
});

describe("costMicros", () => {
  it("prices a Haiku turn from its usage fields, cache tokens included", () => {
    // 12K prompt: 7,200 cache reads, 800 cache writes, 4,000 uncached; 300 out.
    const usage = { inputTokens: 12_000, outputTokens: 300, inputTokenDetails: { noCacheTokens: 4_000, cacheReadTokens: 7_200, cacheWriteTokens: 800 } };
    // 4000*0.1 + 7200*0.01 + 800*0.125 + 300*0.5 = 400 + 72 + 100 + 150
    expect(costMicros("claude-haiku-5-5", usage)).toBe(722);
  });

  it("works out uncached tokens when the provider leaves them out", () => {
    expect(costMicros("claude-haiku-5-5", { inputTokens: 1_000, outputTokens: 0, inputTokenDetails: { cacheReadTokens: 400 } })).toBe(64);
  });

  it("switches Haiku to the long-context rate per request above 100K prompt tokens", () => {
    expect(costMicros("claude-haiku-5-5", { inputTokens: 100_001, outputTokens: 1_000 })).toBe(Math.ceil(100_001 * 0.5 + 1_000 * 2.5));
    // Two steps under the line stay at the base rate even though they add up past it.
    const step = { inputTokens: 60_000, outputTokens: 0 };
    expect(costMicros("claude-haiku-5-5", [step, step])).toBe(12_000);
  });

  it("prices Gemini Flash-Lite at $0.25 in and $1.50 out", () => {
    expect(costMicros("gemini-3.1-flash-lite", { inputTokens: 20_000, outputTokens: 2_000 })).toBe(8_000);
  });

  it("refuses a model without a price", () => {
    expect(() => costMicros("mystery", { inputTokens: 1, outputTokens: 1 })).toThrow(/no price/);
  });
});

describe("worstCaseMicros", () => {
  it("is never below the exact cost of a call inside its limits", () => {
    const worst = worstCaseMicros("claude-haiku-5-5", { promptTokens: 12_000, maxOutputTokens: 300 });
    const anyMix = [
      { inputTokens: 12_000, outputTokens: 300 },
      { inputTokens: 12_000, outputTokens: 300, inputTokenDetails: { cacheWriteTokens: 12_000 } },
    ];
    for (const u of anyMix) expect(worst).toBeGreaterThanOrEqual(costMicros("claude-haiku-5-5", u));
  });

  it("S2: covers a step whose own prompt crosses Haiku's long-context line", () => {
    // Callers reserve per step from that step's prompt, so a 103K third step reserves at the 5x rate.
    for (const promptTokens of [95_000, 99_000, 103_000]) {
      expect(worstCaseMicros("claude-haiku-5-5", { promptTokens, maxOutputTokens: 4_000 })).toBeGreaterThanOrEqual(
        costMicros("claude-haiku-5-5", { inputTokens: promptTokens, outputTokens: 4_000 }),
      );
    }
  });

  it("S11: matches the Haiku 5.5 and Flash-Lite rates cited in docs/costs.md", () => {
    const doc = readFileSync(path.join(process.cwd(), "docs/costs.md"), "utf8");
    const h = PRICES["claude-haiku-5-5"];
    expect(doc).toContain(`$${h.input.toFixed(2)} in, $${h.output.toFixed(2)} out, $${h.cacheRead.toFixed(2)} cache read, $${h.cacheWrite.toFixed(3)} cache write per 1M`);
    expect(doc).toContain(`over ${h.longContextAbove!.toLocaleString("en-GB")} prompt tokens`);
    const g = PRICES["gemini-3.1-flash-lite"];
    expect(doc).toContain(`$${g.input.toFixed(2)}/$${g.output.toFixed(2)} per 1M`);
  });

  it("overestimates tokens from text", () => {
    expect(approxTokens("abcdefghij")).toBe(4);
  });
});
