// GH-93: interview slices. A slice has no chapter: its files are content/slices/<product>/<slice>/
// {scenario,hidden}.json and its id is "slice.<product>.<slice>.<level>", with "@<seed>" for a seeded
// variant. The authored files hold every level; the level filters them here, before the variant
// applies, so every route that loads by id (session, clarify, follow-ups, grade) sees the same round.
import { textInPounds } from "@/src/contracts/money";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { LEVELS, type Level, ScenarioHidden, ScenarioPublic } from "@/src/contracts";
import { splitVariant } from "@/src/scenario/variants/core";

const ROOT = path.join(process.cwd(), "content", "slices");
const SLUG = "[a-z0-9-]+";
const ID = new RegExp(`^slice\\.(${SLUG})\\.(${SLUG})\\.(${LEVELS.join("|")})$`);

export const isSliceId = (id: string) => id.startsWith("slice.");
export const sliceBaseId = (product: string, slice: string) => `slice.${product}.${slice}`;
export const sliceId = (product: string, slice: string, level: Level) => `${sliceBaseId(product, slice)}.${level}`;

// "slice.<product>.<slice>.<level>[@seed]" -> its parts; throws on anything else.
export function parseSliceId(id: string): { product: string; slice: string; level: Level; seed: number } {
  const { base, seed } = splitVariant(id);
  const m = ID.exec(base);
  if (!m) throw new Error(`bad slice id: ${id}`);
  return { product: m[1], slice: m[2], level: m[3] as Level, seed };
}

const read = (product: string, slice: string, file: string) => JSON.parse(readFileSync(path.join(ROOT, product, slice, file), "utf8"));

// The authored scenario at one level: the id names the level, and a level with a budget adds a
// monthly cost check to every test case.
export function levelPublic(s: ScenarioPublic, level: Level): ScenarioPublic {
  const cap = s.levels?.[level].costCapUsd;
  return {
    ...s,
    id: `${s.id}.${level}`,
    level,
    // The bill and the budget are for the whole service, and the run is one cell of it.
    testCases: s.testCases.map((tc) => ({ ...tc, cells: Math.round(1 / (s.simScale?.fraction ?? 1)), ...(s.work?.peakToAverage && { peakToAverage: s.work.peakToAverage.ratio }), invariants: cap === undefined ? tc.invariants : [...tc.invariants, { id: "budget", kind: "monthly_cost_below" as const, usd: cap }] })),
  };
}

// Facts asked only at other levels drop out, and the follow-ups keep only this level's rungs.
export function levelHidden(h: ScenarioHidden, s: ScenarioPublic, level: Level): ScenarioHidden {
  const rungs = new Set(s.levels?.[level].rungs ?? []);
  return {
    ...h,
    id: `${h.id}.${level}`,
    facts: h.facts.filter((f) => !f.levels || f.levels.includes(level)),
    followUps: h.followUps.filter((f) => !f.rung || rungs.has(f.rung)),
  };
}

// The authored files at one level, before any variant. The variant loaders in ./index and ./hidden
// take it from here.
export function sliceAuthored(id: string): ScenarioPublic {
  const { product, slice, level } = parseSliceId(id);
  return levelPublic(ScenarioPublic.parse(read(product, slice, "scenario.json")), level);
}
export function sliceAuthoredHidden(id: string): ScenarioHidden {
  const { product, slice, level } = parseSliceId(id);
  const pub = ScenarioPublic.parse(read(product, slice, "scenario.json"));
  return levelHidden(ScenarioHidden.parse(read(product, slice, "hidden.json")), pub, level);
}

// The ladder: each product teaches one new general skill, easiest first (.tsf/research/classics-gate.md).
// A product not listed goes last, alphabetically.
export const SLICE_LADDER = ["url-shortener", "rate-limiter", "notifications", "consistent-hashing", "unique-id-generator", "metrics-monitoring", "search-autocomplete", "ai-assistant", "ticketing", "video-streaming", "ride-hailing"];

// Every authored slice, for the list page: the public files only, at no level, in ladder order.
export function listSlices(): ScenarioPublic[] {
  const dirs = (p: string) => readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const step = (p: string) => (SLICE_LADDER.includes(p) ? SLICE_LADDER.indexOf(p) : SLICE_LADDER.length);
  const products = dirs(ROOT).sort((a, b) => step(a) - step(b));
  return products.flatMap((product) => dirs(path.join(ROOT, product)).map((slice) => textInPounds(ScenarioPublic.parse(read(product, slice, "scenario.json")))));
}
