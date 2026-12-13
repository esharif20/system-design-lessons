// GH-97 "What about B?": a slice pair's patch, applied to the learner's own board. Steps match by
// component type, never by id, because every board names its boxes differently. A step that cannot
// land says why in plain words rather than running something that is not B.
import type { ComponentType, DesignGraph, GraphEdge, Pair, TestCase } from "@/src/contracts";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { withBudgetFor } from "@/src/sim/bill";
import { buildTimeline } from "@/src/sim/des/schedule";

export type Patched = { ok: true; graph: DesignGraph; cases: TestCase[]; notes: string[]; added: string[] } | { ok: false; why: string; nodeIds: string[] };

const name = (t: ComponentType) => TYPE_LABEL[t].toLowerCase();
const article = (t: ComponentType) => (/^[aeiou]/i.test(TYPE_LABEL[t]) ? "an" : "a");

// One operation's rate times `factor`; the others keep theirs, so the total and the shares move.
export function scaleOp(tc: TestCase, op: string, factor: number): TestCase {
  const ops = tc.load.operations;
  const rates = ops.map((o) => tc.load.rps * o.share * (o.name === op ? factor : 1));
  const rps = rates.reduce((a, b) => a + b, 0);
  return withBudgetFor(tc, {
    ...tc,
    load: { ...tc.load, rps, operations: ops.map((o, i) => ({ ...o, share: rates[i] / rps })) },
    ...(tc.schedule && { schedule: tc.schedule.map((g) => {
      // A step with no op carries every operation by its share, so it grows as the whole load does.
      const k = g.op === undefined ? rps / tc.load.rps : g.op === op ? factor : 1;
      return k === 1 ? g : { ...g, rps: g.rps * k, ...(g.toRps !== undefined && { toRps: g.toRps * k }) };
    }) }),
  });
}
// The whole case at `factor` times its load: every rate moves together, so the shares stay.
export function scaleLoad(tc: TestCase, factor: number): TestCase {
  return withBudgetFor(tc, {
    ...tc,
    load: { ...tc.load, rps: tc.load.rps * factor },
    ...(tc.schedule && { schedule: tc.schedule.map((g) => ({ ...g, rps: g.rps * factor, ...(g.toRps !== undefined && { toRps: g.toRps * factor }) })) }),
  });
}
// The steady rate one operation runs at in a case.
export const opRate = (tc: TestCase, op: string) => tc.load.rps * (tc.load.operations.find((o) => o.name === op)?.share ?? 0);

// A case held at one set of rates, with no burst or schedule.
function heldAt(tc: TestCase, rates: readonly number[]): TestCase {
  const { burst: _burst, ...load } = tc.load;
  void _burst;
  const rps = rates.reduce((a, b) => a + b, 0);
  return { ...tc, schedule: undefined, load: { ...load, rps, operations: load.operations.map((o, i) => ({ ...o, share: rps > 0 ? rates[i] / rps : 0 })) } };
}
// The case held at its busiest moment, through any burst or schedule. A steady case is its own.
export function peakOf(tc: TestCase): TestCase {
  if (!tc.load.burst && !tc.schedule?.length) return tc;
  const total = (r: readonly number[]) => r.reduce((a, b) => a + b, 0);
  const top = buildTimeline(tc, 1).pieces.flatMap((p) => [p.a, p.b]).reduce((a, b) => (total(b) > total(a) ? b : a));
  return heldAt(tc, top.map((r) => r * 1000));
}
// The case held at its average rates over its whole length.
export function averageOf(tc: TestCase): TestCase {
  if (!tc.load.burst && !tc.schedule?.length) return tc;
  const { pieces } = buildTimeline(tc, 1);
  const ms = tc.load.durationS * 1000;
  return heldAt(tc, tc.load.operations.map((_, i) => pieces.reduce((t, p) => t + ((p.a[i] + p.b[i]) / 2) * (p.to - p.from), 0) / ms * 1000));
}
export const peakRps = (tc: TestCase) => peakOf(tc).load.rps;

function freshId(g: DesignGraph, base: string): string {
  const used = new Set([...g.nodes.map((n) => n.id), ...g.edges.map((e) => e.id)]);
  let id = base;
  for (let i = 2; used.has(id); i++) id = `${base}_${i}`;
  return id;
}

// Which operations an arrow carries, out of all the case's operations.
const carried = (e: GraphEdge, all: readonly string[]): string[] => e.ops ?? [...all];

type Step = Pair["patch"][number];
// A step that cannot land: why, and the boxes it is about, so the page can point at them.
type Miss = { why: string; nodeIds: string[] };

function applyStep(g: DesignGraph, step: Step, allOps: readonly string[]): DesignGraph | Miss {
  const typeOf = (id: string) => g.nodes.find((n) => n.id === id)?.type;
  switch (step.op) {
    case "add": {
      const [from, to] = step.between;
      const only = step.ops;
      const moves = (e: GraphEdge) => typeOf(e.from) === from && typeOf(e.to) === to && (!only || carried(e, allOps).some((o) => only.includes(o)));
      const hits = g.edges.filter(moves);
      if (!hits.length) {
        // Only a box these operations reach: another queue on the board is not B.
        const have = g.nodes.filter((n) => n.type === step.nodeType && g.edges.some((e) => e.to === n.id && (!only || carried(e, allOps).some((o) => only.includes(o))))).map((n) => n.id);
        if (have.length) return { why: `your board already has ${article(step.nodeType)} ${name(step.nodeType)} on that path, so it is B already`, nodeIds: have };
        return { why: `there is no arrow from ${article(from)} ${name(from)} to ${article(to)} ${name(to)}${only ? ` carrying ${only.join(", ").replace(/_/g, " ")}` : ""} to put ${article(step.nodeType)} ${name(step.nodeType)} on`, nodeIds: g.nodes.filter((n) => n.type === from || n.type === to).map((n) => n.id) };
      }
      const id = freshId(g, `b_${step.nodeType}`);
      const node = { id, type: step.nodeType, profile: step.profile ?? "generic", label: `${TYPE_LABEL[step.nodeType]} (B)`, params: step.params };
      const edges: GraphEdge[] = [];
      const ids = { n: 0 };
      const eid = () => freshId({ ...g, edges: [...g.edges, ...edges] }, `b_e${++ids.n}`);
      for (const e of g.edges) {
        if (!moves(e)) {
          edges.push(e);
          continue;
        }
        const ops = carried(e, allOps);
        const moved = only ? ops.filter((o) => only.includes(o)) : ops;
        const stay = ops.filter((o) => !moved.includes(o));
        if (stay.length) edges.push({ ...e, ops: stay });
        const opsField = moved.length === allOps.length ? {} : { ops: moved };
        edges.push({ ...e, id: eid(), to: id, ...opsField });
        // One arrow out of the new box for everything it took in.
        if (!edges.some((x) => x.from === id && x.to === e.to)) edges.push({ id: eid(), from: id, to: e.to, protocol: e.protocol, fanout: 1, order: 0, async: false, ...opsField });
      }
      return { ...g, nodes: [...g.nodes, node], edges };
    }
    case "remove": {
      const gone = new Set(g.nodes.filter((n) => n.type === step.nodeType).map((n) => n.id));
      if (!gone.size) return { why: `your board has no ${name(step.nodeType)} to take out, so it is B already`, nodeIds: [] };
      const kept = g.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
      const bridges: GraphEdge[] = [];
      for (const i of g.edges.filter((e) => gone.has(e.to) && !gone.has(e.from))) {
        for (const o of g.edges.filter((e) => gone.has(e.from) && !gone.has(e.to))) {
          const ops = carried(i, allOps).filter((x) => carried(o, allOps).includes(x));
          if (!ops.length) continue;
          bridges.push({ ...o, id: freshId({ ...g, edges: [...kept, ...bridges] }, `b_${i.id}`), from: i.from, ...(ops.length === allOps.length ? { ops: undefined } : { ops }) });
        }
      }
      return { ...g, nodes: g.nodes.filter((n) => !gone.has(n.id)), edges: [...kept, ...bridges] };
    }
    case "set": {
      if (!g.nodes.some((n) => n.type === step.nodeType)) return { why: `your board has no ${name(step.nodeType)} to change`, nodeIds: [] };
      return { ...g, nodes: g.nodes.map((n) => (n.type === step.nodeType ? { ...n, params: { ...n.params, ...step.params } } : n)) };
    }
    case "load":
      return g; // changes the cases, not the board
  }
}

// A queue does no work, so one a patch puts straight in front of a store brings the worker that takes its
// messages (src/sim/noroute.ts). Patches that add their own worker are left as they are.
function withTakers(g: DesignGraph, queues: readonly string[]): { graph: DesignGraph; added: string[] } {
  const typeOf = new Map(g.nodes.map((n) => [n.id, n.type]));
  const added: string[] = [];
  for (const q of queues) {
    const direct = g.edges.filter((e) => e.from === q && typeOf.get(e.to) !== "worker" && typeOf.get(e.to) !== "app_server");
    if (!direct.length) continue;
    const id = freshId(g, "b_worker");
    const ops = direct.some((e) => !e.ops) ? undefined : [...new Set(direct.flatMap((e) => e.ops!))];
    g = {
      ...g,
      nodes: [...g.nodes, { id, type: "worker", profile: "generic", label: `${TYPE_LABEL.worker} (B)`, params: {} }],
      edges: [
        ...g.edges.map((e) => (direct.includes(e) ? { ...e, from: id } : e)),
        { id: freshId(g, "b_take"), from: q, to: id, protocol: direct[0].protocol, fanout: 1, order: 0, async: false, ...(ops && { ops }) },
      ],
    };
    added.push(id);
  }
  return { graph: g, added };
}

export function applyPatch(graph: DesignGraph, patch: Pair["patch"], cases: readonly TestCase[]): Patched {
  const allOps = [...new Set(cases.flatMap((tc) => tc.load.operations.map((o) => o.name)))];
  let g: DesignGraph = structuredClone(graph);
  let cs = [...cases];
  const notes: string[] = [];
  const added: string[] = [];
  for (const step of patch) {
    if (step.op === "load") {
      if (!allOps.includes(step.operation)) return { ok: false, why: `No operation called ${step.operation}.`, nodeIds: [] };
      cs = cs.map((tc) => scaleOp(tc, step.operation, step.factor));
      notes.push(`${step.operation.replace(/_/g, " ")} runs at ${+(step.factor * 100).toPrecision(2)}% of its rate`);
      continue;
    }
    const next = applyStep(g, step, allOps);
    if ("why" in next) return { ok: false, why: next.why.charAt(0).toUpperCase() + next.why.slice(1) + ".", nodeIds: next.nodeIds };
    for (const n of next.nodes) if (!g.nodes.some((x) => x.id === n.id)) added.push(n.id);
    g = next;
    notes.push(step.op === "add" ? `${TYPE_LABEL[step.nodeType]} added between ${name(step.between[0])} and ${name(step.between[1])}` : step.op === "remove" ? `${TYPE_LABEL[step.nodeType]} taken out` : `${TYPE_LABEL[step.nodeType]} changed`);
  }
  const taken = withTakers(g, added.filter((id) => g.nodes.find((n) => n.id === id)?.type === "queue"));
  if (taken.added.length) notes.push(`${TYPE_LABEL.worker} added to take the queue's messages`);
  return { ok: true, graph: taken.graph, cases: cs, notes, added: [...added, ...taken.added] };
}
