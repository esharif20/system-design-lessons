// GH-101: the next three classic slices. One knob each, the size of the peak (figures ours, for
// practice); the app tier, the store and the budget follow it, so the same lesson holds at every size.
import type { ScenarioHidden, ScenarioPublic } from "@/src/contracts";
import type { VariantSpec } from "./core";
import { swap, words } from "./core";

type Size = { rps: number; usd: number };

const money = (n: number) => `$${n.toLocaleString("en-GB")}`;
const edit = (h: ScenarioHidden, id: string, from: string, to: string) => {
  const f = h.facts.find((x) => x.id === id);
  if (!f || from === to) return;
  f.answer = swap(f.answer, from, to);
  if (f.assume) f.assume = swap(f.assume, from, to);
};
const budgetFact = (h: ScenarioHidden, from: number, to: number) => edit(h, "f_cost", money(from), money(to));

// Every design's app tier grows with the load, and the store grows where the slice names one.
function resize(s: ScenarioPublic, now: Size, was: Size, store?: { id: string; param: string; was: number; now: number }) {
  s.testCases = s.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.map((i) => (i.kind === "monthly_cost_below" ? { ...i, usd: now.usd } : i)) }));
  if (s.levels) for (const l of Object.values(s.levels)) l.costCapUsd = now.usd;
  s.referenceSolutions = s.referenceSolutions.map((r) => ({
    ...r,
    graph: {
      ...r.graph,
      nodes: r.graph.nodes.map((n) => {
        if (n.id === "app") return { ...n, params: { ...n.params, instances: Math.ceil((n.params.instances ?? 1) * (now.rps / was.rps)) } };
        if (store && n.id === store.id && n.params[store.param] === store.was) return { ...n, params: { ...n.params, [store.param]: store.now } };
        return n;
      }),
    },
  }));
}

function spec(label: string, shown: string[], rest: Pick<VariantSpec, "pub" | "hidden">): VariantSpec {
  return { knobs: [{ id: "size", label, values: shown.map((l, i) => ({ value: i, label: l })) }], ...rest };
}
const scaleBands = (h: ScenarioHidden, ids: string[], f: number) => {
  h.estimateBands = h.estimateBands.map((b) => (ids.includes(b.id) ? { ...b, low: Math.round(b.low * f), high: Math.round(b.high * f) } : b));
};

// Sharding. Nine in ten requests are saves and one database commits 4,000 a second; the shards are
// the count that runs at about three quarters busy, the way the first size's six do.
type ShardSize = Size & { shards: number };
const SHARD_SIZES: ShardSize[] = [
  { rps: 20_000, shards: 6, usd: 2500 },
  { rps: 24_000, shards: 7, usd: 2900 },
  { rps: 30_000, shards: 9, usd: 3500 },
];
const saves = (s: Size) => s.rps * 0.9;
export const writeWall = spec("Messages at the peak", SHARD_SIZES.map((s) => words(s.rps * 10)), {
  pub(s, k) {
    const [was, now] = [SHARD_SIZES[0], SHARD_SIZES[k.size]];
    resize(s, now, was, { id: "db", param: "shards", was: was.shards, now: now.shards });
    s.testCases = s.testCases.map((tc) => ({ ...tc, label: swap(tc.label, `${words(was.rps)} requests`, `${words(now.rps)} requests`), load: { ...tc.load, rps: now.rps } }));
    s.simScale!.noteMd = swap(s.simScale!.noteMd, `${words(was.rps)} requests`, `${words(now.rps)} requests`);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [SHARD_SIZES[0], SHARD_SIZES[k.size]];
    edit(h, "f_peak", words(saves(was) * 10), words(saves(now) * 10));
    budgetFact(h, was.usd, now.usd);
    scaleBands(h, ["writes_per_s"], now.rps / was.rps);
    const full = saves(now) / 4000;
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_count" ? r : { ...r, guide: `${words(saves(now))} saves a second in the cell over about 4,000 each is ${full.toFixed(1)}, so ${Math.ceil(full)} at full load and ${now.shards} with room.` },
    );
    return h;
  },
});

// Metrics. The flush is twice the usual rate; Cassandra nodes write 32,000 a second each.
type FlushSize = Size & { base: number; nodes: number };
const FLUSH_SIZES: FlushSize[] = [
  { rps: 40_000, base: 20_000, nodes: 2, usd: 1400 },
  { rps: 46_000, base: 23_000, nodes: 2, usd: 1550 },
  { rps: 52_000, base: 26_000, nodes: 2, usd: 1650 },
];
export const flushBurst = spec("Points a second in the flush", FLUSH_SIZES.map((s) => words(s.rps * 10)), {
  pub(s, k) {
    const [was, now] = [FLUSH_SIZES[0], FLUSH_SIZES[k.size]];
    resize(s, now, was, { id: "db", param: "shards", was: was.nodes, now: now.nodes });
    const sub = (t: string, a: string, b: string) => (t.includes(a) ? swap(t, a, b) : t);
    const say = (t: string) => sub(sub(t, `${words(was.rps)} points`, `${words(now.rps)} points`), `${words(was.base)} points`, `${words(now.base)} points`);
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: say(tc.label),
      load: { ...tc.load, rps: now.base },
      schedule: tc.schedule!.map((g) => ({ ...g, rps: now.rps })),
    }));
    s.simScale!.noteMd = say(s.simScale!.noteMd);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [FLUSH_SIZES[0], FLUSH_SIZES[k.size]];
    edit(h, "f_flush", words(was.rps * 10), words(now.rps * 10));
    edit(h, "f_usual", words(was.base * 10), words(now.base * 10));
    budgetFact(h, was.usd, now.usd);
    scaleBands(h, ["flush_per_s"], now.rps / was.rps);
    const pg = Math.ceil(now.rps / 4000);
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_count" ? r : { ...r, guide: `${words(now.rps)} a second over about 32,000 a node is ${(now.rps / 32000).toFixed(1)}, so ${now.nodes} nodes with room. Postgres at about 4,000 each would need ${pg}.` },
    );
    return h;
  },
});

// Autocomplete. The edge and Redis each stop nine in ten, so one index shard sees one in a hundred.
const SUGGEST_SIZES: Size[] = [
  { rps: 40_000, usd: 900 },
  { rps: 48_000, usd: 1000 },
  { rps: 56_000, usd: 1100 },
];
export const keystrokeStorm = spec("Suggestions at the peak", SUGGEST_SIZES.map((s) => words(s.rps * 10)), {
  pub(s, k) {
    const [was, now] = [SUGGEST_SIZES[0], SUGGEST_SIZES[k.size]];
    resize(s, now, was);
    s.testCases = s.testCases.map((tc) => ({ ...tc, label: swap(tc.label, `${words(was.rps)} requests`, `${words(now.rps)} requests`), load: { ...tc.load, rps: now.rps } }));
    s.simScale!.noteMd = swap(s.simScale!.noteMd, `${words(was.rps)} `, `${words(now.rps)} `);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [SUGGEST_SIZES[0], SUGGEST_SIZES[k.size]];
    edit(h, "f_peak", words(was.rps * 10), words(now.rps * 10));
    budgetFact(h, was.usd, now.usd);
    scaleBands(h, ["suggest_per_s"], now.rps / was.rps);
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_count" ? r : { ...r, guide: `${words(now.rps * 10)} a second with 1 in 10 passing the edge and 1 in 10 passing Redis is ${words(now.rps / 10)} across the service, ${words(now.rps / 100)} in the cell.` },
    );
    return h;
  },
});
