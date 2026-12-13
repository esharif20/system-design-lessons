// GH-104: the smallest-fix call. A fix is counted in boxes added or removed plus settings changed, and
// it has to hold the shifted cases without losing the original ones.
import type { DesignGraph, GraphEdge, GraphNode, ScenarioPublic, TestCase, Work } from "@/src/contracts";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { serviceLocked, withWork } from "@/src/scenario/work";
import { getProfile } from "@/src/sim/catalogue";
import { scaleOp } from "@/src/slices/patch";
import { DUEL_REQUESTS, firstFailed, runnersOf, steadyJudge, type FailedCheck, type LabelOf, type Run, type Runners } from "@/src/slices/sweep";

export type Shift = NonNullable<ScenarioPublic["shift"]>;
// undo: the board without this change, everything else as it is.
export type Change = { text: string; undo: (g: DesignGraph) => DesignGraph };

const SETTING: Record<string, string> = { hitRate: "hit rate", serviceMs: "service time", maxQueue: "queue limit", capacityKeys: "keys held", rps: "limit", inputTokens: "input tokens", outputTokens: "output tokens", storedGb: "data stored" };
const setting = (k: string) => SETTING[k] ?? k;

const overlap = (a: GraphEdge, b: GraphEdge) => !a.ops || !b.ops || a.ops.some((o) => b.ops!.includes(o));
const both = (a: GraphEdge, b: GraphEdge) => (a.ops && b.ops ? a.ops.filter((o) => b.ops!.includes(o)) : (a.ops ?? b.ops));

// The board without one box: what called it calls what it called, unless an arrow already does.
function without(g: DesignGraph, id: string): DesignGraph {
  const edges = g.edges.filter((e) => e.from !== id && e.to !== id);
  for (const i of g.edges.filter((e) => e.to === id && e.from !== id)) {
    for (const o of g.edges.filter((e) => e.from === id && e.to !== id)) {
      if (!overlap(i, o) || edges.some((e) => e.from === i.from && e.to === o.to && overlap(e, i) && overlap(e, o))) continue;
      edges.push({ ...i, id: `${i.id}+${o.id}`, to: o.to, ops: both(i, o) });
    }
  }
  return { ...g, nodes: g.nodes.filter((n) => n.id !== id), edges };
}

// The board with a removed box back on its old arrows, in place of any drawn since to go around it.
function restored(g: DesignGraph, before: DesignGraph, box: GraphNode, now: ReadonlyMap<string, string>): DesignGraph {
  const at = (id: string) => (id === box.id ? id : now.get(id));
  const back = before.edges.filter((e) => e.from === box.id || e.to === box.id).flatMap((e) => {
    const [from, to] = [at(e.from), at(e.to)];
    return from && to ? [{ ...e, id: `back:${e.id}`, from, to }] : [];
  });
  const callers = new Set(back.filter((e) => e.to === box.id).map((e) => e.from));
  const called = new Set(back.filter((e) => e.from === box.id).map((e) => e.to));
  const wasThere = (e: GraphEdge) => before.edges.some((b) => at(b.from) === e.from && at(b.to) === e.to && overlap(b, e));
  return { ...g, nodes: [...g.nodes, box], edges: [...g.edges.filter((e) => !(callers.has(e.from) && called.has(e.to)) || wasThere(e)), ...back] };
}

// Boxes pair up by id first, then by type, since a learner may delete a box and draw it again.
function pairUp(before: DesignGraph, after: DesignGraph): { pairs: [GraphNode, GraphNode][]; added: GraphNode[]; removed: GraphNode[] } {
  const pairs: [GraphNode, GraphNode][] = [];
  const left = new Set(before.nodes);
  const fresh: GraphNode[] = [];
  const take = (b: GraphNode, a: GraphNode) => {
    left.delete(b);
    pairs.push([b, a]);
  };
  for (const a of after.nodes) {
    const b = before.nodes.find((n) => n.id === a.id && n.type === a.type);
    if (b) take(b, a);
    else fresh.push(a);
  }
  const added: GraphNode[] = [];
  for (const a of fresh) {
    const b = [...left].find((n) => n.type === a.type);
    if (b) take(b, a);
    else added.push(a);
  }
  return { pairs, added, removed: [...left] };
}

// Settings that say how the work behaves, not what was built: typing a better number is not a fix.
const WORK = ["hitRate", "serviceMs"];

// The board as it is marked: those settings as they were. Where the problem states its work (GH-119),
// that sets every hit rate, an added cache's too.
export function asMarked(before: DesignGraph, after: DesignGraph, cases: readonly TestCase[] = [], work?: Work): DesignGraph {
  const was = new Map(pairUp(before, after).pairs.map(([b, a]) => [a.id, b]));
  const marked: DesignGraph = {
    ...after,
    nodes: after.nodes.map((n) => {
      const b = was.get(n.id);
      if (!b) return n;
      const params = { ...n.params };
      for (const k of WORK) {
        if (b.params[k] === undefined) delete params[k];
        else params[k] = b.params[k];
      }
      return { ...n, params };
    }),
  };
  return work ? withWork(marked, { work, cases }) : marked;
}

// `work`: the boards already run on the stated work, so a rate or a profile's time that moved is a
// result of the change that moved it, not a change of its own.
export function fixDiff(before: DesignGraph, after: DesignGraph, labelOf: (id: string) => string, work?: Work): Change[] {
  const { pairs, added, removed } = pairUp(before, after);
  const out: Change[] = added.map((a) => ({ text: `${labelOf(a.id)} added`, undo: (g) => without(g, a.id) }));
  const now = new Map(pairs.map(([b, a]) => [b.id, a.id]));
  for (const b of removed) out.push({ text: `${b.label ?? TYPE_LABEL[b.type]} removed`, undo: (g) => restored(g, before, b, now) });
  for (const [b, a] of pairs) {
    const put = (change: (n: GraphNode) => GraphNode) => (g: DesignGraph): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === a.id ? change(n) : n)) });
    if (a.profile !== b.profile) out.push({ text: `${labelOf(a.id)}: ${b.profile} to ${a.profile}`, undo: put((n) => ({ ...n, profile: b.profile })) });
    for (const k of [...new Set([...Object.keys(b.params), ...Object.keys(a.params)])].sort()) {
      const [was, now] = [b.params[k], a.params[k]];
      if (was === now || (work && (k === "hitRate" || (k === "serviceMs" && (serviceLocked(a) || serviceLocked(b)))))) continue;
      const undo = put((n) => {
        const params = { ...n.params };
        if (was === undefined) delete params[k];
        else params[k] = was;
        return { ...n, params };
      });
      const note = WORK.includes(k) ? " (not used when marking: it describes the work, not the design)" : "";
      out.push({ text: `${labelOf(a.id)}: ${setting(k)} ${was ?? "default"} to ${now ?? "default"}${note}`, undo });
    }
  }
  return out;
}

// How many of the workers a fix added have no partition to read. Each Kafka partition goes to one worker of
// a box, so a box has no use for more workers than the partitions feeding it. Read from the board: the run
// counts a queue's consumers and does not know this. A box that also gets work another way is left out.
export function idleWorkers(before: DesignGraph, after: DesignGraph): number {
  const count = (n: GraphNode | undefined, k: "instances" | "partitions") => n?.params[k] ?? (n ? getProfile(n.type, n.profile).defaults.instances : 0);
  const was = new Map(pairUp(before, after).pairs.map(([b, a]) => [a.id, b]));
  return after.nodes.filter((n) => n.type === "worker").reduce((total, n) => {
    const feeds = after.edges.filter((e) => e.to === n.id).map((e) => after.nodes.find((x) => x.id === e.from));
    if (!feeds.length || feeds.some((f) => f?.type !== "queue" || f.profile !== "kafka")) return total;
    const partitions = [...new Set(feeds)].reduce((t, q) => t + count(q, "partitions"), 0);
    const added = count(n, "instances") - count(was.get(n.id), "instances");
    return total + Math.max(0, Math.min(added, count(n, "instances") - partitions));
  }, 0);
}

export const shiftCases = (cases: readonly TestCase[], shift: Shift): TestCase[] => cases.map((tc) => ({ ...scaleOp(tc, shift.op, shift.factor), label: shift.label }));

// A run this short can end before an overloaded box shows it, so the shifted load is marked harder
// than the original: on more than one seed, and a queue must drain. A queue past 100% busy only moves
// the work to where no check looks, and its backlog grows for as long as the load lasts. Where a case
// has its own lag check, that check says how much backlog is too much (GH-113).
const SHIFT_SEEDS = [0, 1, 2];
const onSeeds = (cases: readonly TestCase[]): TestCase[] => cases.flatMap((tc) => SHIFT_SEEDS.map((k) => ({ ...tc, seed: tc.seed + k })));

// The first check a board misses over some cases, or null when it holds them all.
async function firstMiss(graph: DesignGraph, cases: readonly TestCase[], { simulate, analyse }: Runners, labelOf?: LabelOf, drains = false): Promise<FailedCheck | null> {
  const queues = new Set(graph.nodes.filter((n) => n.type === "queue").map((n) => n.id));
  const steady = steadyJudge(graph, analyse, labelOf);
  for (const tc of cases) {
    const r = await simulate(graph, tc, DUEL_REQUESTS);
    const miss = firstFailed(tc, r);
    if (miss) return miss;
    const lagJudged = tc.invariants.some((i) => i.kind === "queue_lag_below" && !i.op);
    if (drains && !lagJudged && r.nodes.some((n) => queues.has(n.id) && n.utilisation >= 1)) return { caseLabel: tc.label, label: "Queues keep up with what arrives" };
    const slow = await steady(tc, drains);
    if (slow) return { caseLabel: slow.caseLabel, label: slow.label, ...(slow.busy && { busy: slow.busy }) };
  }
  return null;
}

export type FixVerdict =
  | { ok: false; broke: "original" | "shifted"; check: FailedCheck; changes: string[] }
  | { ok: true; changes: string[]; spare: string[]; price?: string }; // spare: changes the fix also holds without; price: what it costs that the run cannot see

// Moving to Cassandra moves the sharding inside the store, and gives up the unique key. It can still refuse a duplicate, at a price no run shows.
const priceOf = (before: DesignGraph, after: DesignGraph): string | undefined =>
  pairUp(before, after).pairs.some(([b, a]) => b.type === "database" && b.profile !== "cassandra" && a.profile === "cassandra")
    ? "Cassandra splits its keys over its nodes by consistent hashing, so the sharding is still there, inside the store. It has no unique key. Where two writes must not claim the same value, each needs IF NOT EXISTS, which takes several trips between copies. This run does not charge for that."
    : undefined;

export async function markFix(before: DesignGraph, after: DesignGraph, cases: readonly TestCase[], shift: Shift, run: Run | Runners, labelOf: LabelOf, work?: Work): Promise<FixVerdict> {
  const runners = runnersOf(run);
  const diff = fixDiff(before, after, labelOf, work);
  const changes = diff.map((c) => c.text);
  const marked = asMarked(before, after, cases, work);
  const shifted = onSeeds(shiftCases(cases, shift));
  // The original first: a fix that loses what already worked is the more useful thing to hear.
  const lost = await firstMiss(marked, cases, runners, labelOf);
  if (lost) return { ok: false, broke: "original", check: lost, changes };
  const missed = await firstMiss(marked, shifted, runners, labelOf, true);
  if (missed) return { ok: false, broke: "shifted", check: missed, changes };
  const spare: string[] = [];
  if (diff.length > shift.referenceDiff) {
    for (const c of diff) {
      const g = work ? withWork(c.undo(marked), { work, cases }) : c.undo(marked); // a box gone can leave another first in line
      if (!(await firstMiss(g, cases, runners, labelOf)) && !(await firstMiss(g, shifted, runners, labelOf, true))) spare.push(c.text);
    }
  }
  const price = priceOf(before, marked);
  return { ok: true, changes, spare, ...(price && { price }) };
}
