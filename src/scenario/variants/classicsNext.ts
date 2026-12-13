// GH-101: the sharding and metrics pipeline slices. One knob each, the size of the peak (figures ours, for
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

// Sharding. Eight in ten requests are saves and one database commits 4,000 a second; the shards are
// the count that runs at about three quarters busy, the way the first size's six do.
type ShardSize = Size & { shards: number };
const SHARD_SIZES: ShardSize[] = [
  { rps: 22_500, shards: 6, usd: 5100 },
  { rps: 27_000, shards: 7, usd: 6000 },
  { rps: 33_750, shards: 9, usd: 7400 },
];
const saves = (s: Size) => s.rps * 0.8;
export const writeWall = spec("Messages at the peak", SHARD_SIZES.map((s) => words(saves(s) * 10)), {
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
      r.id !== "r_count" ? r : { ...r, guide: `${words(saves(now))} saves a second in the cell over about 4,000 each is ${full.toFixed(1)}, so ${Math.ceil(full)} at full load and ${now.shards} with room. The 4,000 is for Postgres. A Cassandra node takes more small writes, so judge a Cassandra answer by its own stated figure.` },
    );
    return h;
  },
});

// Metrics. The flush is twice the usual rate; Cassandra nodes write 32,000 a second each. Behind the queue
// 10 seconds of flush has 15 to be written, as a point may be 5 late, so `nodes` covers 10/15 of it. The queue and
// its writers grow with the flush, a partition for each writer; dashboards, alert checks and roll-ups stay as they are.
type FlushSize = Size & { base: number; nodes: number; writers: number };
const FLUSH_SIZES: FlushSize[] = [
  { rps: 40_000, base: 20_000, nodes: 1, writers: 10, usd: 3700 },
  { rps: 46_000, base: 23_000, nodes: 1, writers: 12, usd: 4000 },
  { rps: 52_000, base: 26_000, nodes: 2, writers: 13, usd: 4250 },
];
export const flushBurst = spec("Points a second in the flush", FLUSH_SIZES.map((s) => words(s.rps * 10)), {
  pub(s, k) {
    const [was, now] = [FLUSH_SIZES[0], FLUSH_SIZES[k.size]];
    resize(s, now, was, { id: "db", param: "shards", was: was.nodes, now: now.nodes });
    s.referenceSolutions = s.referenceSolutions.map((r) => ({
      ...r,
      graph: { ...r.graph, nodes: r.graph.nodes.map((n) => (n.id === "queue" ? { ...n, params: { ...n.params, partitions: now.writers } } : n.id === "writer" ? { ...n, params: { ...n.params, instances: now.writers } } : n)) },
    }));
    const sub = (t: string, a: string, b: string) => (t.includes(a) ? swap(t, a, b) : t);
    const say = (t: string) => sub(sub(t, `${words(was.rps)} points`, `${words(now.rps)} points`), `${words(was.base)} points`, `${words(now.base)} points`);
    s.testCases = s.testCases.map((tc) => {
      const rate = (o: { name: string; share: number }) => (o.name === "ingest" ? now.base : o.share * tc.load.rps);
      const rps = tc.load.operations.reduce((t, o) => t + rate(o), 0);
      return {
        ...tc,
        label: say(tc.label),
        load: { ...tc.load, rps, operations: tc.load.operations.map((o) => ({ ...o, share: rate(o) / rps })) },
        ...(tc.schedule && { schedule: tc.schedule.map((g) => ({ ...g, rps: now.rps })) }),
      };
    });
    s.simScale!.noteMd = say(s.simScale!.noteMd);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [FLUSH_SIZES[0], FLUSH_SIZES[k.size]];
    edit(h, "f_flush", words(was.rps * 10), words(now.rps * 10));
    edit(h, "f_usual", words(was.base * 10), words(now.base * 10));
    budgetFact(h, was.usd, now.usd);
    scaleBands(h, ["flush_per_s"], now.rps / was.rps);
    const owed = Math.round(now.rps / 150) * 100; // a second, over the 15 seconds
    // What the queue does in front of one Postgres, and in front of the full design's own store.
    const gains = (n: FlushSize) => `gains ${words(n.rps - 4000)} a second in the flush and still ${words(n.base - 4000)} a second after it`;
    const down = (n: FlushSize) => {
      const spare = n.nodes * 32_000 - n.base;
      return `20 seconds down at ${words(n.base)} a second leaves ${words(n.base * 20)} points; the store writes ${words(n.nodes * 32_000)} a second, ${words(spare)} more than arrive, so they clear in about ${Math.round((n.base * 20) / spare)} seconds`;
    };
    if (now !== was) h.rubric = h.rubric.map((r) => (r.id !== "r_queue" ? r : { ...r, guide: swap(swap(r.guide, gains(was), gains(now)), down(was), down(now)) }));
    const some = (n: number) => (n === 1 ? "one node" : `${["two", "three"][n - 2]} nodes`);
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_count" ? r : { ...r, guide: `Behind a queue a point may be 5 seconds late, so 10 seconds of flush at ${words(now.rps)} a second has 15 seconds to be written: about ${words(owed)} a second. A node writes about 32,000, so ${some(now.nodes)}. Written to directly, the store meets the whole ${words(now.rps)}, so ${some(Math.ceil(now.rps / 32000))}. Accept more nodes if they say what the room is for, such as losing one; the run does not ask for it.` },
    );
    return h;
  },
});
