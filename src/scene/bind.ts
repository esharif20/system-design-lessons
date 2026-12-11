// Turns authored steps (metric names) into what the stage draws (numbers), from a Metrics map.
// A step file never holds a computed number: every chip, pill, flag and flow rate is looked up here.
import {
  CELEBRITY_POSTS_PER_SECOND, cacheWritesPerSecond, fanoutScene, lookupsPerRead,
  type FanoutDesign, type FanoutInput,
} from "@/src/explainer/model";
import type {
  Chart, ChartSpec, Series, Chip, ChipSpec, Flow, FlagSpec, Format, Level, Metrics, Pane, SliderSpec, StepSpec, StepState, View, ViewSpec, WhatIf,
} from "./types";

const int = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

export function format(n: number, f: Format): string {
  switch (f) {
    case "int": return int.format(n);
    case "pct": return !Number.isFinite(n) ? "∞" : n > 0 && n < 0.01 ? "<1%" : `${int.format(n * 100)}%`;
    case "times": return `${n >= 10 ? int.format(n) : (Math.round(n * 10) / 10).toFixed(1)}×`;
    case "ms": return !Number.isFinite(n) ? "unbounded" : n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${n >= 10 ? int.format(n) : n.toFixed(1)} ms`;
    case "ratio": return `${int.format(n)} to 1`;
    case "x": return `×${int.format(n)}`;
    case "days": return duration(n);
    case "pass": return n >= 1 ? "PASS" : "BREACH";
  }
}

// A span given in days, in the unit a person would say it in: "2.6 hours", "3 days", "2.7 years".
function duration(days: number): string {
  if (!Number.isFinite(days)) return "never";
  const one = (n: number, unit: string) => `${n >= 10 ? int.format(n) : (Math.round(n * 10) / 10).toString()} ${unit}${Math.round(n * 10) / 10 === 1 ? "" : "s"}`;
  if (days < 1 / 24) return one(days * 24 * 60, "minute");
  if (days < 1) return one(days * 24, "hour");
  if (days < 60) return one(days, "day");
  if (days < 730) return one(days / 30, "month");
  return one(days / 365, "year");
}

export const levelOf = (util: number): Level => (util >= 1 ? "bad" : util >= 0.7 ? "warn" : "ok");

const need = (m: Metrics, key: string): number => {
  if (!(key in m)) throw new Error(`scene metric "${key}" is not defined`);
  return m[key];
};

// "{reads}" -> "5,820"; "{read.over|times}" -> "6.8×". Default format is int.
export const fill = (text: string, m: Metrics): string =>
  text.replace(/\{([\w.]+)(?:\|(\w+))?\}/g, (_, key: string, f?: string) => format(need(m, key), (f as Format) ?? "int"));

export function bindChip(c: ChipSpec, m: Metrics): Chip {
  const raw = need(m, c.metric);
  return { id: c.id, label: c.label, value: format(raw, c.format), raw, level: c.levelFrom ? levelOf(need(m, c.levelFrom)) : c.level ?? "ok" };
}

const bindFlag = (f: FlagSpec, m: Metrics) => (f.when && need(m, f.when) < 1 ? [] : [{ at: f.at, text: fill(f.text, m), level: f.level }]);

// Queued squares at a node that cannot keep up: min(util, 4) * 3 (spec §5), none below 100%.
export const heldSquares = (util: number): number => (util >= 1 ? Math.round(Math.min(util, 4) * 3) : 0);

export function bindView(v: ViewSpec, m: Metrics): View {
  const util = Object.fromEntries(Object.entries(v.util).map(([id, key]) => [id, need(m, key)]));
  return {
    show: v.show,
    ghost: v.ghost ?? [],
    ...(v.down?.length ? { down: v.down } : {}),
    ...(v.highlight?.length ? { highlight: v.highlight } : {}),
    links: v.links,
    flows: v.flows.map((f): Flow => ({
      link: f.link,
      op: f.op,
      perSecond: need(m, f.rate),
      ...(f.fanout ? { fanout: need(m, f.fanout) } : {}),
      ...(f.tint ? { tint: f.tint } : {}),
      ...(f.speed !== undefined ? { speed: f.speed } : {}),
      ...(f.quiet ? { quiet: true } : {}),
    })),
    util,
    flags: (v.flags ?? []).flatMap((f) => bindFlag(f, m)),
    held: Object.fromEntries(Object.entries(v.stacks ?? {}).map(([id, key]) => [id, heldSquares(need(m, key))])),
    ...(v.queueFill ? { queueFill: v.queueFill } : {}),
    tags: Object.fromEntries(Object.entries(v.tags ?? {}).map(([id, t]) => [id, fill(t, m)])),
    ...(v.rows ? { rows: v.rows } : {}),
    ...(v.scan ? { scan: v.scan } : {}),
    ...(v.cells ? { cells: v.cells } : {}),
    ...(v.fleet ? { fleet: Object.fromEntries(Object.entries(v.fleet).map(([id, f]) => [id, { disks: need(m, f.disks), perDay: need(m, f.perDay) }])) } : {}),
    ...(v.linkTags ? { linkTags: Object.fromEntries(Object.entries(v.linkTags).map(([id, t]) => [id, fill(t, m)])) } : {}),
  };
}

export function bindChart(c: ChartSpec, m: Metrics, series: Series): Chart {
  // A series name may hold "{metric}", so a slider can pick among precomputed runs.
  const name = fill(c.series, m);
  const values = series[name];
  if (!values) throw new Error(`scene series "${name}" is not defined`);
  return {
    kind: c.kind,
    values,
    edges: c.kind === "histogram" ? series[`${name}.edges`] ?? [] : [],
    sorted: !!c.sorted,
    markers: (c.markers ?? []).map((k) => ({ label: k.label, value: need(m, k.metric) })),
    limits: (c.limits ?? []).map((k) => ({ label: k.label, value: need(m, k.metric) })),
    ...(c.highlightAbove ? { highlightAbove: need(m, c.highlightAbove) } : {}),
    axis: c.axis,
  };
}

export function bindStep(s: StepSpec, m: Metrics, previous?: StepState, series: Series = {}): StepState {
  const chips = s.chips.map((c) => bindChip(c, m)).map((c) => {
    const before = previous?.chips.find((p) => p.id === c.id);
    return { ...c, changed: before ? before.value !== c.value : false, ...(before ? { before: before.raw } : {}) };
  });
  const panes = s.panes?.map((p): Pane => ({ ...bindView(p, m), label: p.label, ...(p.phoneFocus ? { phoneFocus: p.phoneFocus } : {}) }));
  return {
    ...bindView(s, m),
    id: s.id, name: s.name, title: s.title, tag: s.tag, chips, camera: s.camera,
    body: s.body.map((b) => fill(b, m)),
    callout: { kind: s.callout.kind, text: fill(s.callout.text, m) },
    changed: s.changed.map((c) => ({ ...c, text: fill(c.text, m) })),
    ...(s.card ? { card: { label: s.card.label, text: fill(s.card.text, m) } } : {}),
    ...(s.control ? { control: s.control } : {}),
    ...(panes ? { panes } : {}),
    ...(s.lesson ? { lesson: s.lesson } : {}),
    ...(s.chart ? { chart: bindChart(s.chart, m, series) } : {}),
    ...(s.whatIf ? { whatIf: { label: s.whatIf.label, base: s.whatIf.base, options: s.whatIf.options.map((o) => bindWhatIf(s, o, m, chips)) } } : {}),
    ...(s.predict ? { predict: { ...s.predict, why: fill(s.predict.why, m) } } : {}),
  };
}

// An option is the step's view with the option's fields laid over it, bound to the same metrics.
function bindWhatIf(s: StepSpec, o: NonNullable<StepSpec["whatIf"]>["options"][number], m: Metrics, stepChips: Chip[]): WhatIf {
  const { id, label, note, chips, ref, ours, ...view } = o;
  return {
    ...bindView({ ...s, ...view }, m), id, label, note: fill(note, m),
    chips: chips ? chips.map((c) => bindChip(c, m)) : stepChips,
    ...(ref ? { ref } : { ours: true as const }),
  };
}

// ---- sliders ------------------------------------------------------------------------------------

// Track position 0..1 <-> value; log sliders put equal ratios at equal distances.
export function sliderValue(s: SliderSpec, t: number): number {
  const k = Math.min(1, Math.max(0, t));
  const v = s.scale === "log" ? s.min * (s.max / s.min) ** k : s.min + (s.max - s.min) * k;
  return Math.round(v);
}
export function sliderPosition(s: SliderSpec, v: number): number {
  const c = Math.min(s.max, Math.max(s.min, v));
  return s.scale === "log" ? Math.log(c / s.min) / Math.log(s.max / s.min) : (c - s.min) / (s.max - s.min);
}

// ---- fan-out metrics (scene "fanout") -----------------------------------------------------------

export type FanoutBase = { readsPerSecond: number; postsPerSecond: number; averageFollowers: number };

// Every number the fan-out scene shows. Simulator outputs come from fanoutScene(); the rest is input
// arithmetic, named as such. A read p99 under overload is Infinity: the queue never drains.
export function fanoutMetrics(base: FanoutBase, celebrityAudience: number): Metrics {
  const input: FanoutInput = { ...base, celebrityAudience };
  const m: Metrics = {
    reads: base.readsPerSecond,
    posts: base.postsPerSecond,
    followers: base.averageFollowers,
    "followers.rest": Math.max(0, base.averageFollowers - 12), // tiles beyond the 12 drawn
    audience: celebrityAudience,
    ratio: base.readsPerSecond / base.postsPerSecond,
    "write.cacheWrites": cacheWritesPerSecond(base),
  };
  for (const d of ["read", "write", "hybrid"] as FanoutDesign[]) {
    const s = fanoutScene(d, input);
    m[`${d}.ops`] = s.opsPerSecond;
    m[`${d}.util`] = s.util;
    m[`${d}.over`] = s.util; // the same number, shown as "6.8×"
    m[`${d}.p99`] = s.overloaded ? Infinity : s.readP99Ms;
    m[`${d}.lookups`] = lookupsPerRead(d, base);
    for (const [id, n] of Object.entries(s.nodes)) {
      m[`${d}.${id}.util`] = n.util;
      m[`${d}.${id}.rps`] = n.rps;
    }
  }
  m["celebrity.posts"] = CELEBRITY_POSTS_PER_SECOND; // the model's input for the one large account
  return m;
}
