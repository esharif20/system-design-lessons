// GH-124: the monthly budget of every problem, for the whole service, in round pounds: one for each seeded
// variant, the authored one first. Each is the full design's cost at London prices plus about 20%, rounded
// to £500. Two exceptions. Where Call it's fix needs more, the budget is what that costs plus 3% (ticketing
// and unique IDs). The AI assistant has about 17%: its wrong fix, paying for more calls at once, is turned
// down by its price, which is only 20% over. content/budgets.test.ts holds them to that.
import type { ScenarioHidden, ScenarioPublic } from "@/src/contracts";
import { USD_PER_GBP } from "@/src/contracts/money";
import { swap } from "./core";

export const BUDGETS_GBP: Record<string, readonly number[]> = {
  "slice.url-shortener.redirect-storm": [49_000, 51_000, 52_000],
  "slice.rate-limiter.runaway-client": [45_000, 42_000, 47_000],
  "slice.notifications.sale-email": [32_500, 39_000, 41_500],
  "slice.consistent-hashing.write-wall": [66_500, 73_500, 85_500],
  "slice.unique-id-generator.order-ids": [17_000, 18_500, 20_000],
  "slice.metrics-monitoring.flush-burst": [47_000, 49_500, 59_500],
  "slice.search-autocomplete.prefix-surge": [49_000, 50_500, 51_500],
  "slice.ai-assistant.model-bill": [23_000, 28_500, 34_000],
  "slice.ticketing.event-page": [87_000, 87_000, 87_000, 86_000, 86_000, 86_000, 89_000, 88_500, 89_000],
  "slice.video-streaming.play-position": [1_047_000, 1_004_500, 1_187_000, 989_000, 949_000, 1_070_500, 1_173_500, 1_077_500, 1_365_000],
  "slice.ride-hailing.stadium-requests": [15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 16_500],
  "slice.player-profiles.launch-night": [59_000, 63_000, 66_000],
};

export const budgetUsd = (gbp: number) => Number((gbp * USD_PER_GBP).toFixed(2));
// The budget belongs to the slice, whatever the level.
const of = (base: string) => BUDGETS_GBP[base.replace(/\.(mid|senior|staff)$/, "")];

export function budgetPublic(base: string, seed: number, s: ScenarioPublic): ScenarioPublic {
  const gbp = of(base)?.[seed - 1];
  if (seed === 1 || gbp === undefined) return s;
  const usd = budgetUsd(gbp);
  return {
    ...s,
    testCases: s.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.map((i) => (i.kind === "monthly_cost_below" ? { ...i, usd } : i)) })),
    ...(s.levels && { levels: Object.fromEntries(Object.entries(s.levels).map(([k, l]) => [k, l.costCapUsd === undefined ? l : { ...l, costCapUsd: usd }])) as typeof s.levels }),
  };
}
export function budgetHidden(base: string, seed: number, h: ScenarioHidden): ScenarioHidden {
  const row = of(base);
  if (seed === 1 || !row) return h;
  const say = (t: string) => swap(t, `£${row[0].toLocaleString("en-GB")}`, `£${row[seed - 1].toLocaleString("en-GB")}`);
  return { ...h, facts: h.facts.map((f) => (f.id !== "f_cost" ? f : { ...f, answer: say(f.answer), ...(f.assume && { assume: say(f.assume) }) })) };
}
