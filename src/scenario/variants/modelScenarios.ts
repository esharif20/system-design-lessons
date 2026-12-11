// The three chapter 2 data-model capstones. Their grade is counted, so the knobs are the sizes that
// change the counts and the read budget the counts are checked against.
import type { ScenarioHidden } from "@/src/contracts";
import type { VariantSpec } from "./core";
import { resize, round2, scaleBand, swap, words } from "./core";

const fact = (h: ScenarioHidden, id: string, from: string, to: string) => {
  const f = h.facts.find((x) => x.id === id)!;
  f.answer = swap(f.answer, from, to);
  if (f.assume) f.assume = swap(f.assume, from, to);
};
// A new read budget: the code check, its sentence and the follow-up that fires above it.
const budget = (h: ScenarioHidden, op: string, from: number, to: number) => {
  h.requirements = h.requirements.map((r) => (r.code?.op === op && r.code.metric === "lookups" ? { ...r, check: swap(r.check, `at most ${from} records`, `at most ${to} records`), code: { ...r.code, max: to } } : r));
  h.followUps = h.followUps.map((u) => (u.trigger.kind === "count_over" && u.trigger.op === op && u.trigger.metric === "lookups" ? { ...u, trigger: { ...u.trigger, max: to } } : u));
};
const scaled = (s: { domain?: { entities: { id: string; count: number }[] } }, ids: string[], f: number) =>
  Object.fromEntries(s.domain!.entities.filter((e) => ids.includes(e.id)).map((e) => [e.id, Math.round(e.count * f)]));

export const profileStore: VariantSpec = {
  knobs: [
    { id: "members", label: "Members", values: [{ value: 20e6, label: "20 million" }, { value: 8e6, label: "8 million" }, { value: 40e6, label: "40 million" }] },
    { id: "budget", label: "Records a profile view may read", values: [{ value: 10, label: "10" }, { value: 9, label: "9" }, { value: 12, label: "12" }] },
  ],
  pub(s, k, d) {
    const f = k.members / d.members;
    // Members and what each member owns grow together; organisations and regions do not.
    resize(s, scaled(s, ["member", "position", "education", "recommendation"], f));
    s.contextMd = swap(swap(s.contextMd, `${words(d.members)} members`, `${words(k.members)} members`), `at most ${d.budget} records`, `at most ${k.budget} records`);
    s.workload = s.workload!.map((o) => (o.id === "view-profile" ? { ...o, perSecond: round2(o.perSecond * f) } : o));
    return s;
  },
  hidden(h, k, d) {
    const f = k.members / d.members;
    const visitors = (d.members * 0.4); // the authored 8 million daily visitors of 20 million members
    fact(h, "f_views", words(visitors), words(visitors * f));
    budget(h, "view-profile", d.budget, k.budget);
    h.estimateBands = h.estimateBands.map((b) => scaleBand(b, f));
    return h;
  },
};

export const schemaEvolution: VariantSpec = {
  knobs: [
    { id: "members", label: "Members", values: [{ value: 50e6, label: "50 million" }, { value: 20e6, label: "20 million" }, { value: 100e6, label: "100 million" }] },
    { id: "budget", label: "Records a profile view may read", values: [{ value: 15, label: "15" }, { value: 12, label: "12" }, { value: 20, label: "20" }] },
  ],
  pub(s, k, d) {
    resize(s, scaled(s, ["member", "activity"], k.members / d.members));
    s.contextMd = swap(s.contextMd, `at most ${d.budget} records`, `at most ${k.budget} records`);
    return s;
  },
  hidden(h, k, d) {
    fact(h, "f_deadline", words(d.members), words(k.members));
    budget(h, "view-profile", d.budget, k.budget);
    h.estimateBands = h.estimateBands.map((b) => scaleBand(b, k.members / d.members));
    return h;
  },
};

// Records reached at `depth` steps, counting the start: 1 + p + p^2 + ...
const reach = (p: number, depth: number) => Array.from({ length: depth + 1 }, (_, i) => p ** i).reduce((a, b) => a + b, 0);
export const graphOrNot: VariantSpec = {
  knobs: [
    { id: "connections", label: "Connections per member", values: [{ value: 20, label: "20" }, { value: 15, label: "15" }, { value: 30, label: "30" }] },
    { id: "members", label: "Members", values: [{ value: 5e6, label: "5 million" }, { value: 2e6, label: "2 million" }, { value: 10e6, label: "10 million" }] },
  ],
  pub(s, k, d) {
    resize(s, { person: k.members }, { knows: k.connections });
    s.contextMd = swap(s.contextMd, `${words(d.members)} members`, `${words(k.members)} members`);
    return s;
  },
  hidden(h, k, d) {
    const f = h.facts.find((x) => x.id === "f_connections")!;
    f.answer = swap(f.answer, `About ${d.connections} on average`, `About ${k.connections} on average`);
    f.assume = swap(f.assume!, `about ${d.connections} connections`, `about ${k.connections} connections`);
    // The bands sit around the exact reach as the authored ones do: a little under to a little over.
    h.estimateBands = h.estimateBands.map((b) => {
      const depth = b.id === "pymk_two" ? 2 : 3;
      const at = reach(k.connections, depth);
      return { ...b, low: round2(at * 0.95), high: round2(at * 1.07) };
    });
    return h;
  },
};
