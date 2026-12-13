// GH-100: the three classic slices. One knob each, the size of the spike (figures ours, for
// practice); the app tier and the budget (budgets.ts) follow it, so the same lesson holds at every size.
import type { ScenarioPublic } from "@/src/contracts";
import type { VariantSpec } from "./core";
import { swap, words } from "./core";

type Size = { rps: number; app: number };

function resizeCell(s: ScenarioPublic, now: Size, was: Size) {
  s.referenceSolutions = s.referenceSolutions.map((r) => ({
    ...r,
    // Only the app tier a design already sized as the reference does; a "just add servers" design keeps its own.
    graph: { ...r.graph, nodes: r.graph.nodes.map((n) => (n.id === "app" && n.params.instances === was.app ? { ...n, params: { ...n.params, instances: now.app } } : n)) },
  }));
}

function spec<S extends Size>(label: string, sizes: S[], of: (n: S) => string, rest: Pick<VariantSpec, "pub" | "hidden">): VariantSpec {
  return { knobs: [{ id: "size", label, values: sizes.map((s, i) => ({ value: i, label: of(s) })) }], ...rest };
}

const edit = (h: Parameters<VariantSpec["hidden"]>[0], id: string, from: string, to: string) => {
  const f = h.facts.find((x) => x.id === id);
  if (!f || from === to) return;
  f.answer = swap(f.answer, from, to);
  if (f.assume) f.assume = swap(f.assume, from, to);
};

const URL_SIZES = [
  { rps: 40_000, app: 6 },
  { rps: 45_000, app: 7 },
  { rps: 50_000, app: 7 },
];
const LAUNCH_SIZES = [
  { rps: 40_000, app: 6 },
  { rps: 45_000, app: 7 },
  { rps: 50_000, app: 7 },
];
const readStorm = (label: string, sizes: Size[]) => spec(label, sizes, (s) => words(s.rps * 10), {
  pub(s, k) {
    const [was, now] = [sizes[0], sizes[k.size]];
    resizeCell(s, now, was);
    s.testCases = s.testCases.map((tc) => ({ ...tc, label: swap(tc.label, `${words(was.rps)} requests`, `${words(now.rps)} requests`), load: { ...tc.load, rps: now.rps } }));
    s.simScale!.noteMd = swap(s.simScale!.noteMd, `${words(was.rps)} requests`, `${words(now.rps)} requests`);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [sizes[0], sizes[k.size]];
    edit(h, "f_peak", words(was.rps * 10), words(now.rps * 10));
    const f = now.rps / was.rps;
    h.estimateBands = h.estimateBands.map((b) => ({ ...b, low: Math.round(b.low * f), high: Math.round(b.high * f) }));
    h.rubric = h.rubric.map((r) => (r.id !== "r_numbers" || now === was ? r : { ...r, guide: swap(swap(r.guide, words(was.rps * 10), words(now.rps * 10)), words(was.rps), words(now.rps)) }));
    return h;
  },
});
export const redirectStorm = readStorm("Requests at the peak", URL_SIZES);
export const launchNight = readStorm("Requests at the peak", LAUNCH_SIZES); // GH-106: the disguised twin

// The loop is ten times the normal traffic of the cell; each client's bucket stays at 1,000 a second.
// Every request is checked, so with the loop doubled the largest size keeps the one limiter 90% busy.
const RL_SIZES = [
  { rps: 55_000, app: 2 },
  { rps: 44_000, app: 2 },
  { rps: 60_500, app: 2 },
];
const normal = (s: Size) => s.rps / 11;
export const runawayClient = spec("From the looping client", RL_SIZES, (s) => words(normal(s) * 10), {
  pub(s, k) {
    const [was, now] = [RL_SIZES[0], RL_SIZES[k.size]];
    resizeCell(s, now, was);
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: tc.label.replace(`${words(tc.load.rps)} requests`, `${words((tc.load.rps * now.rps) / was.rps)} requests`),
      load: { ...tc.load, rps: (tc.load.rps * now.rps) / was.rps },
      // The normal traffic, and in the first case a little of the loop as well.
      invariants: tc.invariants.map((i) => (i.kind === "throughput_at_least" ? { ...i, rps: normal(now) + (i.rps - normal(was)) } : i)),
    }));
    s.simScale!.noteMd = swap(s.simScale!.noteMd, `${words(was.rps)} requests`, `${words(now.rps)} requests`);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [RL_SIZES[0], RL_SIZES[k.size]];
    edit(h, "f_noisy", words(normal(was) * 10), words(normal(now) * 10));
    edit(h, "f_usual", `${words(normal(was) / 10)} requests`, `${words(normal(now) / 10)} requests`);
    edit(h, "f_normal", words(normal(was)), words(normal(now)));
    // 100 times its usual rate at every size, so only the first band moves.
    const f = now.rps / was.rps;
    h.estimateBands = h.estimateBands.map((b) => (b.id === "noisy_per_s" ? { ...b, low: Math.round(b.low * f), high: Math.round(b.high * f) } : b));
    return h;
  },
});

// Sized in the cell's burst rate. One partition takes 10,000 a second and a gateway or a server 4,000, so
// each size has as many gateways as servers, and the queue is the first box to run out when the sends grow.
const SALE_SIZES = [
  { rps: 9_000, app: 4, partitions: 1 },
  { rps: 17_500, app: 7, partitions: 2 },
  { rps: 18_000, app: 8, partitions: 2 },
];
export const saleEmail = spec("Sends a second in the burst", SALE_SIZES, (s) => words(s.rps * 10), {
  pub(s, k) {
    const [was, now] = [SALE_SIZES[0], SALE_SIZES[k.size]];
    resizeCell(s, now, was);
    const say = (t: string) => swap(t, `${words(was.rps)} `, `${words(now.rps)} `);
    // Only the first case carries the burst; the outage comes on an ordinary day.
    s.testCases = s.testCases.map((tc) => (tc.schedule ? { ...tc, label: say(tc.label), schedule: tc.schedule.map((g) => ({ ...g, rps: now.rps })) } : tc));
    s.simScale!.noteMd = say(s.simScale!.noteMd);
    if (now !== was) {
      s.referenceSolutions = s.referenceSolutions.map((r) => ({ ...r, graph: { ...r.graph, nodes: r.graph.nodes.map((n) => (n.id === "bulk" ? { ...n, params: { ...n.params, partitions: now.partitions } } : n.id === "gateway" ? { ...n, params: { ...n.params, instances: now.app } } : n)) } }));
      s.pairs = s.pairs.map((p) => ({ ...p, patch: p.patch.map((x) => (x.op === "add" && x.nodeType === "queue" ? { ...x, params: { ...x.params, partitions: now.partitions + 1 } } : x)) }));
    }
    return s;
  },
  hidden(h, k) {
    const [was, now] = [SALE_SIZES[0], SALE_SIZES[k.size]];
    edit(h, "f_burst", words(was.rps * 10), words(now.rps * 10));
    const f = now.rps / was.rps;
    h.estimateBands = h.estimateBands.map((b) => ({ ...b, low: Math.round(b.low * f), high: Math.round(b.high * f) }));
    const sum = (rps: number) => `${words(rps)} a second arrive and the log takes about 4,000, so the backlog grows by ${words(rps - 4000)} a second. After 10 seconds that is ${words((rps - 4000) * 10)}, which takes about ${Math.round((rps - 4000) / 400)} seconds`;
    h.rubric = h.rubric.map((r) => (r.id !== "r_lag" || now === was ? r : { ...r, guide: swap(r.guide, sum(was.rps), sum(now.rps)) }));
    return h;
  },
});
