// GH-89: seeded capstone variants, so a second attempt is a new interview rather than a replay.
// A capstone declares a few knobs; each knob's first value is the authored scenario. Seed 1 is that
// authored scenario, and seeds 2..N walk every other combination of knob values in a fixed order, so
// CI can check all of them. Everything a knob changes (facts, test cases, bands, thresholds, follow-up
// triggers) is derived from its value in code; nothing is copied out by hand. Every figure stays a
// value of ours "in this scenario", never a claim about the book.
import type { ScenarioHidden, ScenarioPublic } from "@/src/contracts";

export type KnobValue = { value: number; label: string };
// values[0] is the authored default.
export type Knob = { id: string; label: string; values: readonly KnobValue[] };
export type Picked = Record<string, number>;

export type VariantSpec = {
  knobs: readonly Knob[];
  pub: (s: ScenarioPublic, k: Picked, base: Picked) => ScenarioPublic;
  hidden: (h: ScenarioHidden, k: Picked, base: Picked) => ScenarioHidden;
};

// The id a variant travels under: the session row, the URL and the browser's storage all keep it, so
// every server route loads the same variant the learner saw without a new column.
export const variantId = (base: string, seed: number) => (seed <= 1 ? base : `${base}@${seed}`);
export function splitVariant(id: string): { base: string; seed: number } {
  const m = /^(.+)@(\d{1,4})$/.exec(id);
  return m ? { base: m[1], seed: Number(m[2]) } : { base: id, seed: 1 };
}

export const variantCount = (spec: VariantSpec) => spec.knobs.reduce((n, k) => n * k.values.length, 1);

// Seed n -> the (n-1)th combination, first knob changing slowest; seed 1 picks every default.
export function knobIndexes(spec: VariantSpec, seed: number): number[] {
  const n = variantCount(spec);
  if (!Number.isInteger(seed) || seed < 1 || seed > n) throw new Error(`no variant ${seed}: this scenario has ${n}`);
  let rest = seed - 1;
  const out: number[] = [];
  for (let i = spec.knobs.length - 1; i >= 0; i--) {
    const len = spec.knobs[i].values.length;
    out[i] = rest % len;
    rest = Math.floor(rest / len);
  }
  return out;
}
export function picked(spec: VariantSpec, seed: number): Picked {
  const idx = knobIndexes(spec, seed);
  return Object.fromEntries(spec.knobs.map((k, i) => [k.id, k.values[idx[i]].value]));
}
export const defaults = (spec: VariantSpec): Picked => picked(spec, 1);

// What the learner is told about this variant: one line per knob, e.g. "Daily users: 14 million".
export function describe(spec: VariantSpec, seed: number): string[] {
  const idx = knobIndexes(spec, seed);
  return spec.knobs.map((k, i) => `${k.label}: ${k.values[idx[i]].label}`);
}

// Another seed, never the one just played. `random` is injectable so tests are deterministic.
export function nextSeed(count: number, current: number, random: () => number = Math.random): number {
  if (count < 2) return current;
  const n = 1 + Math.floor(random() * (count - 1)); // 1..count-1
  return n >= current ? n + 1 : n;
}

export function applyPublic(spec: VariantSpec, s: ScenarioPublic, seed: number): ScenarioPublic {
  if (seed === 1) return s;
  return { ...spec.pub(structuredClone(s), picked(spec, seed), defaults(spec)), id: variantId(s.id, seed) };
}
export function applyHidden(spec: VariantSpec, h: ScenarioHidden, seed: number): ScenarioHidden {
  if (seed === 1) return h;
  return { ...spec.hidden(structuredClone(h), picked(spec, seed), defaults(spec)), id: variantId(h.id, seed) };
}

// Text edits fail loudly: if an author rewords a sentence a knob edits, CI says so rather than the
// variant silently keeping the old number.
export function swap(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`variant text "${from}" not found in: ${text.slice(0, 80)}`);
  return text.split(from).join(to);
}

// Plain-English numbers for the copy: 6,000 / 14 million / 2.5.
export function words(n: number): string {
  if (n >= 1e6 && n % 1e5 === 0) return `${+(n / 1e6).toFixed(1)} million`;
  return n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
}
// Round to something a person would say: 2 significant figures.
export const round2 = (n: number) => Number(n.toPrecision(2));
export const scaleBand = (b: { id: string; low: number; high: number }, f: number) => ({ ...b, low: round2(b.low * f), high: round2(b.high * f) });

// Model scenarios: a new size or fan-out has to reach the domain and every reference's data model
// alike, because the schema insists a reference states the domain exactly.
export function resize(s: ScenarioPublic, counts: Record<string, number>, pers: Record<string, number> = {}): ScenarioPublic {
  const ent = <T extends { id: string; count: number }>(e: T) => (e.id in counts ? { ...e, count: counts[e.id] } : e);
  const rel = <T extends { id: string; per: number }>(r: T) => (r.id in pers ? { ...r, per: pers[r.id] } : r);
  if (s.domain) s.domain = { entities: s.domain.entities.map(ent), relationships: s.domain.relationships.map(rel) };
  s.referenceSolutions = s.referenceSolutions.map((r) => (r.model ? { ...r, model: { ...r.model, entities: r.model.entities.map(ent), relationships: r.model.relationships.map(rel) } } : r));
  return s;
}
