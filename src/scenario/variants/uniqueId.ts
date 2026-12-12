// GH-102: the unique ID generator slice. One knob, the size of the sale (figures ours, for practice);
// the app tier and the budget follow it, so the same lesson holds at every size: a sequence, sharded
// or not, stops the sale when its database does. Renewals of server numbers stay at 2 a second.
import type { ScenarioHidden } from "@/src/contracts";
import type { VariantSpec } from "./core";
import { swap, words } from "./core";

type Size = { rps: number; app: number; shards: number; usd: number };
// shards: how many sequences one per 4,000 commits a second needs to run under 20 ms (the gate sweep).
const SIZES: Size[] = [
  { rps: 20_000, app: 4, shards: 6, usd: 1500 },
  { rps: 25_000, app: 5, shards: 8, usd: 1600 },
  { rps: 30_000, app: 6, shards: 8, usd: 1700 },
];

const RENEWALS = 2;

const money = (n: number) => `$${n.toLocaleString("en-GB")}`;
const edit = (h: ScenarioHidden, id: string, from: string, to: string) => {
  const f = h.facts.find((x) => x.id === id);
  if (!f || from === to) return;
  f.answer = swap(f.answer, from, to);
  if (f.assume) f.assume = swap(f.assume, from, to);
};

export const orderIds: VariantSpec = {
  knobs: [{ id: "size", label: "Orders at the peak", values: SIZES.map((s, i) => ({ value: i, label: words(s.rps * 10) })) }],
  pub(s, k) {
    const [was, now] = [SIZES[0], SIZES[k.size]];
    const say = (t: string) => swap(t, `${words(was.rps)} IDs`, `${words(now.rps)} IDs`);
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: say(tc.label),
      load: {
        ...tc.load,
        rps: now.rps + RENEWALS,
        operations: tc.load.operations.map((o) => ({ ...o, share: (o.name === "next_id" ? now.rps : RENEWALS) / (now.rps + RENEWALS) })),
      },
      invariants: tc.invariants.map((i) => (i.kind === "monthly_cost_below" ? { ...i, usd: now.usd } : i)),
    }));
    if (s.levels) for (const l of Object.values(s.levels)) l.costCapUsd = now.usd;
    s.simScale!.noteMd = say(s.simScale!.noteMd);
    s.referenceSolutions = s.referenceSolutions.map((r) => ({
      ...r,
      graph: { ...r.graph, nodes: r.graph.nodes.map((n) => (n.id === "app" ? { ...n, params: { ...n.params, instances: now.app } } : n)) },
    }));
    return s;
  },
  hidden(h, k) {
    const [was, now] = [SIZES[0], SIZES[k.size]];
    if (now === was) return h;
    edit(h, "f_peak", words(was.rps * 10), words(now.rps * 10));
    edit(h, "f_cost", money(was.usd), money(now.usd));
    const f = now.rps / was.rps;
    h.estimateBands = h.estimateBands.map((b) => (b.id === "ids_per_s" ? { ...b, low: Math.round(b.low * f), high: Math.round(b.high * f) } : b));
    h.rubric = h.rubric.map((r) => {
      if (r.id === "r_b") return { ...r, guide: `One primary commits about 4,000 a second; the cell needs ${words(now.rps)}, so ${now.shards} shards, over the budget. Every order also waits on it, so an outage stops the sale.` };
      if (r.id === "r_numbers") return { ...r, guide: swap(swap(r.guide, words(was.rps * 10), words(now.rps * 10)), words(was.rps), words(now.rps)) };
      return r;
    });
    return h;
  },
};
