// GH-124: the monthly budget of every problem, for the whole service, in round pounds: one for each seeded
// variant, the authored one first. Each is the full design's cost at London prices plus about 20%, or what
// Call it's fix costs plus 3% where that is more (ticketing, video streaming and two sizes of unique IDs),
// rounded up to £500. content/budgets.test.ts holds them to that.
import type { ScenarioHidden, ScenarioPublic } from "@/src/contracts";
import { USD_PER_GBP } from "@/src/contracts/money";
import { swap } from "./core";

export const BUDGETS_GBP: Record<string, readonly number[]> = {
  "slice.url-shortener.redirect-storm": [63_000, 67_000, 69_500],
  "slice.rate-limiter.runaway-client": [78_000, 68_000, 83_000],
  "slice.notifications.sale-email": [32_500, 39_500, 41_500],
  "slice.consistent-hashing.write-wall": [85_500, 96_500, 114_000],
  "slice.unique-id-generator.order-ids": [22_000, 25_000, 27_000],
  "slice.metrics-monitoring.flush-burst": [51_000, 53_500, 63_500],
  "slice.search-autocomplete.prefix-surge": [60_500, 63_000, 66_000],
  "slice.ai-assistant.model-bill": [67_500, 83_500, 100_000],
  "slice.ticketing.event-page": [133_500, 132_500, 134_500, 124_000, 123_500, 125_000, 161_500, 160_500, 163_500],
  "slice.video-streaming.play-position": [1_274_000, 1_228_000, 1_406_000, 1_185_000, 1_145_000, 1_264_500, 1_450_000, 1_361_500, 1_644_000],
  "slice.ride-hailing.stadium-requests": [16_500, 17_000, 17_500, 17_000, 17_500, 18_000, 17_500, 18_000, 19_500],
  "slice.player-profiles.launch-night": [103_000, 112_500, 120_500],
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
