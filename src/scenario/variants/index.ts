// GH-89: which capstones vary, and the one place a variant id becomes a variant scenario.
import { LEVELS, type ScenarioHidden, type ScenarioPublic } from "@/src/contracts";
import { modelBill } from "./aiAssistant";
import { launchNight, redirectStorm, runawayClient, saleEmail } from "./classics";
import { prefixSurge } from "./autocomplete";
import { flushBurst, writeWall } from "./classicsNext";
import { applyHidden, applyPublic, splitVariant, variantCount, type VariantSpec } from "./core";
import { eventPage } from "./eventPage";
import { budgetHidden, budgetPublic } from "./budgets";
import { homeTimeline } from "./homeTimeline";
import { llmLatency } from "./llmLatency";
import { graphOrNot, profileStore, schemaEvolution } from "./modelScenarios";
import { playPosition } from "./playPosition";
import { stadiumRequests } from "./stadiumRequests";
import { orderIds } from "./uniqueId";

// A slice (GH-93) is played at three levels, each its own id; the knobs are the same at every level.
const atEveryLevel = (base: string, spec: VariantSpec) => Object.fromEntries(LEVELS.map((l) => [`${base}.${l}`, spec]));

export { nextSeed, splitVariant, variantId } from "./core";

export const VARIANTS: Record<string, VariantSpec> = {
  "ddia-1e.1.home-timeline": homeTimeline,
  "ddia-1e.1.llm-latency-budget": llmLatency,
  "ddia-1e.2.graph-or-not": graphOrNot,
  "ddia-1e.2.profile-store": profileStore,
  "ddia-1e.2.schema-evolution": schemaEvolution,
  ...atEveryLevel("slice.video-streaming.play-position", playPosition),
  ...atEveryLevel("slice.ticketing.event-page", eventPage),
  ...atEveryLevel("slice.ride-hailing.stadium-requests", stadiumRequests),
  ...atEveryLevel("slice.search-autocomplete.prefix-surge", prefixSurge),
  ...atEveryLevel("slice.url-shortener.redirect-storm", redirectStorm),
  ...atEveryLevel("slice.player-profiles.launch-night", launchNight), // GH-106: the disguised twin
  ...atEveryLevel("slice.rate-limiter.runaway-client", runawayClient),
  ...atEveryLevel("slice.notifications.sale-email", saleEmail),
  ...atEveryLevel("slice.consistent-hashing.write-wall", writeWall),
  ...atEveryLevel("slice.metrics-monitoring.flush-burst", flushBurst),
  ...atEveryLevel("slice.unique-id-generator.order-ids", orderIds),
  ...atEveryLevel("slice.ai-assistant.model-bill", modelBill),
};

// What the page shows about the variant in play; absent for a scenario without knobs.
// No knob values: they are facts the learner earns in Clarify, so the browser only learns the number.
export type VariantInfo = { baseId: string; seed: number; count: number };
export function variantInfo(id: string): VariantInfo | undefined {
  const { base, seed } = splitVariant(id);
  const spec = VARIANTS[base];
  return spec && { baseId: base, seed, count: variantCount(spec) };
}

// Loaders hand over the authored files with the variant's seed; an unknown seed throws, so a made-up
// id is a 404 rather than the default scenario under a false name.
export function variantPublic(id: string, authored: ScenarioPublic): ScenarioPublic {
  const { base, seed } = splitVariant(id);
  const spec = VARIANTS[base];
  if (!spec) {
    if (seed !== 1 || base !== id) throw new Error(`${base} has no variants`);
    return authored;
  }
  return budgetPublic(base, seed, applyPublic(spec, authored, seed));
}
export function variantHidden(id: string, authored: ScenarioHidden): ScenarioHidden {
  const { base, seed } = splitVariant(id);
  const spec = VARIANTS[base];
  if (!spec) {
    if (seed !== 1 || base !== id) throw new Error(`${base} has no variants`);
    return authored;
  }
  return budgetHidden(base, seed, applyHidden(spec, authored, seed));
}
