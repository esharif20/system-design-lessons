// GH-97: A beside B on the same seed, and a sweep over the flip fact's number to the flip point.
// Runs go through `run`, so the page uses the sim worker and tests call the simulator directly.
// None of this touches the grade or the attempt record: it is practice on the learner's own board.
import type { ComponentType, DesignGraph, Pair, SimResult, TestCase } from "@/src/contracts";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { analyse as analyseHere } from "@/src/sim";
import { getProfile } from "@/src/sim/catalogue";
import { buildTimeline } from "@/src/sim/des/schedule";
import { checkLine } from "./doc";
import { applyPatch, opRate, scaleLoad, scaleOp, type Patched } from "./patch";

export type Run = (graph: DesignGraph, tc: TestCase, maxRequests: number) => Promise<SimResult>;
export type Analyse = (graph: DesignGraph, tc: TestCase) => Promise<SimResult>;
// A and B side by side run in the event simulator on the cases' own seeds. The sweep uses the
// steady-state model instead: a short simulated window at each rate ends before a queue has time to
// build, so it would put the flip far past the point where a box really saturates.
export type Runners = { simulate: Run; analyse: Analyse };
// A bare Run still gets the steady-state rule (GH-113), worked out where it is called.
export const runnersOf = (run: Run | Runners): Runners => (typeof run === "function" ? { simulate: run, analyse: async (g, tc) => analyseHere(g, tc) } : run);
export type Side = { met: number; total: number; costUsd: number; p99Ms: number; over?: Record<string, number> };
export type Winner = "a" | "b" | "tie";
export type CaseFace = { caseId: string; label: string; a: Side; b: Side; winner: Winner };
export type SweepPoint = { x: number; a: Side; b: Side; winner: Winner };
export type Flip = { winner: "b" | "a"; above: number } | null; // "B wins above N" (or A, when the sweep runs the other way)
export type Duel = { cases: CaseFace[]; winner: Winner; sweep?: { unit: string; points: SweepPoint[]; flip: Flip; now: number } };

// The same request budget as the pass mark for the side-by-side.
export const DUEL_REQUESTS = 5000;

export function side(r: SimResult): Side {
  return {
    met: r.invariants.filter((i) => i.pass).length,
    total: r.invariants.length,
    costUsd: r.monthlyCostUsd,
    over: Object.fromEntries((r.nodes ?? []).filter((n) => n.utilisation > 1).map((n) => [n.id, n.utilisation])),
    p99Ms: Math.max(0, ...Object.values(r.ops).map((o) => o.p99Ms)),
  };
}
// More checks met wins. Level on checks, the cheaper one wins only if both hold: price does not pick
// between two designs that both fail. Within 2% on cost is level too.
export function winner(a: Side, b: Side): Winner {
  if (a.met !== b.met) return a.met > b.met ? "a" : "b";
  if (a.met < a.total) return "tie";
  const gap = Math.abs(a.costUsd - b.costUsd) / Math.max(1, a.costUsd, b.costUsd);
  if (gap < 0.02) return "tie";
  return a.costUsd < b.costUsd ? "a" : "b";
}
const overall = (ws: Winner[]): Winner => {
  const a = ws.filter((w) => w === "a").length;
  const b = ws.filter((w) => w === "b").length;
  return a === b ? "tie" : a > b ? "a" : "b";
};

// Why neither side held: the busiest box that is past its capacity under A and under B alike, in a
// case both fail. B never had a chance to show against it.
export function sharedBottleneck(cases: readonly CaseFace[]): { nodeId: string; utilisation: number } | null {
  let worst: { nodeId: string; utilisation: number } | null = null;
  for (const { a, b } of cases) {
    if (a.met === a.total || b.met === b.total) continue;
    for (const [nodeId, u] of Object.entries(b.over ?? {})) {
      if (a.over?.[nodeId] !== undefined && u > (worst?.utilisation ?? 0)) worst = { nodeId, utilisation: u };
    }
  }
  return worst;
}
// The rate a case runs at, as a person would say it: 9,960 is "10,000".
export const roundRate = (n: number) => Math.round(n / 100) * 100;

// Evenly spaced points, rounded to something a person would say.
export function points(from: number, to: number, steps: number): number[] {
  return Array.from({ length: steps }, (_, i) => Number((from + ((to - from) * i) / (steps - 1)).toPrecision(2)));
}

// Where the winner changes for good: the last point before the final run of B (or A) wins, refined
// by one run at the midpoint. Null when one side wins (or ties) everywhere.
export async function flipPoint(pts: SweepPoint[], at: (x: number) => Promise<Winner>): Promise<Flip> {
  const last = pts.at(-1)?.winner;
  if (!last || last === "tie") return null;
  let i = pts.length - 1;
  while (i > 0 && pts[i - 1].winner === last) i--;
  if (i === 0) return null;
  const lo = pts[i - 1].x;
  const hi = pts[i].x;
  const mid = Number(((lo + hi) / 2).toPrecision(2));
  return { winner: last, above: (await at(mid)) === last ? lo : mid };
}

export async function duel(graph: DesignGraph, pair: Pair, cases: readonly TestCase[], { simulate: run, analyse }: Runners): Promise<{ patched: Patched; duel?: Duel }> {
  const patched = applyPatch(graph, pair.patch, cases);
  if (!patched.ok) return { patched };
  const faces: CaseFace[] = [];
  for (const [i, tc] of cases.entries()) {
    const a = side(await run(graph, tc, DUEL_REQUESTS));
    const b = side(await run(patched.graph, patched.cases[i], DUEL_REQUESTS));
    faces.push({ caseId: tc.id, label: tc.label, a, b, winner: winner(a, b) });
  }
  const out: Duel = { cases: faces, winner: overall(faces.map((f) => f.winner)) };
  if (pair.sweep) {
    const sw = pair.sweep;
    // The steady case carries the sweep: no schedule, no failure, so only the rate moves.
    const base = cases.find((tc) => !tc.schedule && tc.failures.length === 0) ?? cases[0];
    const now = opRate(base, sw.op);
    const at = (x: number) => scaleOp(base, sw.op, x / now);
    const pointAt = async (x: number): Promise<SweepPoint> => {
      const p = applyPatch(graph, pair.patch, [at(x)]);
      if (!p.ok) throw new Error(p.why);
      const a = side(await analyse(graph, at(x)));
      const b = side(await analyse(p.graph, p.cases[0]));
      return { x, a, b, winner: winner(a, b) };
    };
    const pts: SweepPoint[] = [];
    for (const x of points(sw.from, sw.to, sw.steps)) pts.push(await pointAt(x));
    out.sweep = { unit: sw.unit, points: pts, flip: await flipPoint(pts, async (x) => (await pointAt(x)).winner), now: roundRate(now) };
  }
  return { patched, duel: out };
}

// GH-104: where a design breaks. Every case is run at a multiple of its load, on its own seed, and a
// bisection over a fixed grid finds the first multiple where any check fails. It assumes that more
// load never mends a failed check, which holds for a fixed design.
export const BREAK = { from: 1, to: 20, step: 0.1 } as const;
const GRID = Math.round((BREAK.to - BREAK.from) / BREAK.step);
const gridX = (i: number) => Number((BREAK.from + i * BREAK.step).toFixed(1));

// `busy`: no check failed in the short run, but this box gets more work than it can finish.
export type Busy = { nodeId: string; utilisation: number };
// `backlog`: the lag check fails on the full load's backlog, which the short run ends too soon to show.
// `bill`: the check is the monthly cost, so no box gave way.
export type FailedCheck = { caseLabel: string; label: string; busy?: Busy; backlog?: true; bill?: true };
// The first check a run missed, in the words the results list uses.
export function firstFailed(tc: TestCase, r: SimResult): FailedCheck | null {
  const miss = r.invariants.find((i) => !i.pass);
  const inv = miss && tc.invariants.find((i) => i.id === miss.id);
  return miss ? { caseLabel: tc.label, label: inv ? checkLine(inv) : miss.label, ...(inv?.kind === "monthly_cost_below" && { bill: true as const }) } : null;
}
// p99Ms is the p99 of the check the chart follows, so the curve and its limit line are one number.
export type LoadPoint = { x: number; p99Ms: number; failed: FailedCheck | null; hottest: Busy | null };
export type Break = {
  at: number | null; // null: every check still held at the top of the sweep
  point: LoadPoint; // the run at `at`, or at the top of the sweep
  limit: { op?: string; ms: number } | null; // the p99 check the chart follows
  points: LoadPoint[]; // every run made, by load
};

// In the steady state a queue past 100% busy delays only the work behind it, so it and its workers can
// go first only where queue lag is checked. A check the event run failed is blamed by `blame`, below.
export const canGoFirst = (type: ComponentType | undefined, lagFails: boolean) => type !== undefined && type !== "client" && (lagFails || (type !== "queue" && type !== "worker"));

// GH-113: DUEL_REQUESTS is a fraction of a second at these rates, so an overloaded box can end the run
// before any check shows it. The steady-state model says what the case's full length would, at the rate
// the case states and then through its bursts and schedule. It leaves failures to the event run, so it
// only ever adds misses.
export type LabelOf = (nodeId: string) => string;
export type SteadyMiss = FailedCheck & { hottest: Busy };
const boxName = (graph: DesignGraph): LabelOf => (id) => {
  const n = graph.nodes.find((x) => x.id === id);
  return n ? (n.label ?? TYPE_LABEL[n.type]) : id;
};

// The stretches a burst or a schedule cuts a case into, each at its own average rate. Most cases have neither.
function phases(tc: TestCase): { seconds: number; tc: TestCase }[] {
  if (!tc.load.burst && !tc.schedule?.length) return [];
  const { burst: _burst, ...load } = tc.load;
  void _burst;
  return buildTimeline(tc, 1).pieces.flatMap((p) => {
    const rates = p.a.map((a, i) => ((a + p.b[i]) / 2) * 1000);
    const rps = rates.reduce((x, y) => x + y, 0);
    const operations = load.operations.map((o, i) => ({ ...o, share: rps > 0 ? rates[i] / rps : 0 }));
    return [{ seconds: (p.to - p.from) / 1000, tc: { ...tc, schedule: undefined, load: { ...load, rps, operations } } }];
  });
}

// `drains`: with no lag check to judge it, a queue that never drains is a miss too, and so is a full
// box behind it.
export function steadyJudge(graph: DesignGraph, analyse: Analyse, labelOf: LabelOf = boxName(graph)) {
  const typeOf = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const queues = graph.nodes.filter((n) => n.type === "queue").map((n) => n.id);
  // What a request waits for: a queue answers at once, so nothing behind it is on that path.
  const front = queues.length ? { ...graph, edges: graph.edges.filter((e) => typeOf.get(e.from) !== "queue") } : graph;
  const behind = (from: string) => {
    const seen = new Set([from]);
    for (const at of seen) for (const e of graph.edges) if (e.from === at) seen.add(e.to);
    seen.delete(from);
    return [...seen];
  };
  // Cases often differ only in their burst or failure, which this model ignores: one run serves them.
  const memo = new Map<string, Promise<SimResult>>();
  const nodesAt = async (g: DesignGraph, tc: TestCase) => {
    const { burst: _burst, ...load } = tc.load;
    const key = `${g === front ? "front" : g === graph ? "all" : g.edges.map((e) => e.id).join()}:${JSON.stringify(load)}`;
    const r = memo.get(key) ?? analyse(g, { ...tc, load, schedule: undefined, failures: [], invariants: [] });
    memo.set(key, r);
    return new Map((await r).nodes.map((n) => [n.id, n]));
  };
  type Nodes = Map<string, SimResult["nodes"][number]>;
  // How many times over the work it can finish a queue is given: by its consumers, or by a box behind them
  // in what requests on the path leave it. More consumers cannot get past a full database.
  // Queues that share a full box each hold a place in its line for every consumer, so each gets that share
  // of it. One that needs less than its share is served in time, however far behind the other falls.
  const consumersOf = new Map(graph.nodes.filter((n) => n.type === "queue").map((n) => [n.id, n.params.consumers ?? getProfile(n.type, n.profile).defaults.consumers]));
  const alone = new Map(queues.map((q) => [q, { ...graph, edges: graph.edges.filter((e) => e.from === q || typeOf.get(e.from) !== "queue") }]));
  const queueLoad = async (q: string, onPath: Nodes, all: Nodes, tc: TestCase): Promise<number> => {
    if ((all.get(q)?.throughputRps ?? 0) <= 0) return 0;
    const own = queues.length > 1 ? await nodesAt(alone.get(q)!, tc) : all;
    return Math.max(all.get(q)?.utilisation ?? 0, ...behind(q).map((id) => {
      const taken = onPath.get(id)?.utilisation ?? 0;
      const load = (nodes: Nodes) => ((nodes.get(id)?.utilisation ?? 0) - taken) / (1 - taken);
      const sharing = queues.filter((x) => x === q || behind(x).includes(id));
      const share = consumersOf.get(q)! / sharing.reduce((t, x) => t + consumersOf.get(x)!, 0);
      return load(all) > 1 && load(own) < share ? load(own) / share : load(all);
    }));
  };
  // The strictest p99 check on an operation that waits at this box.
  const waitLimit = (tc: TestCase, nodeId: string): number => Math.min(...tc.invariants.flatMap((i) => {
    if (i.kind !== "p99_below") return [];
    const ops = i.op ? [i.op] : tc.load.operations.map((o) => o.name);
    return ops.some((op) => reaches(op).has(nodeId)) ? [i.ms] : [];
  }));
  const reached = new Map<string, Set<string>>();
  const reaches = (op: string): Set<string> => {
    const known = reached.get(op);
    if (known) return known;
    const seen = new Set(graph.nodes.filter((n) => n.type === "client").map((n) => n.id));
    for (const at of seen) for (const e of front.edges) if (e.from === at && (!e.ops || e.ops.includes(op))) seen.add(e.to);
    reached.set(op, seen);
    return seen;
  };
  // The strictest lag check on this queue's work: one that names no operation, or one put on this queue.
  const puts = new Map<string, Set<string>>();
  const onQueue = (op: string): Set<string> => {
    const known = puts.get(op);
    if (known) return known;
    const seen = new Set(graph.nodes.filter((n) => n.type === "client").map((n) => n.id));
    for (const at of seen) for (const e of graph.edges) if (e.from === at && (!e.ops || e.ops.includes(op))) seen.add(e.to);
    puts.set(op, seen);
    return seen;
  };
  type LagCheck = Extract<TestCase["invariants"][number], { kind: "queue_lag_below" }>;
  const lagCheckOn = (tc: TestCase, q: string): LagCheck | undefined =>
    tc.invariants.flatMap((i) => (i.kind === "queue_lag_below" && (!i.op || onQueue(i.op).has(q)) ? [i] : [])).sort((a, b) => a.ms - b.ms)[0];
  // Through a burst or a schedule, a box given more than it can finish builds up a wait, which drains when
  // the load falls. It is a miss once the wait passes a limit a check sets.
  const surge = async (tc: TestCase): Promise<SteadyMiss | null> => {
    const waits = new Map<string, number>();
    const build = (id: string, load: number, seconds: number): number => {
      const ms = Math.max(0, (waits.get(id) ?? 0) + (load - 1) * seconds * 1000);
      waits.set(id, ms);
      return ms;
    };
    for (const p of phases(tc)) {
      if (p.tc.load.rps <= 0) {
        for (const id of waits.keys()) build(id, 0, p.seconds);
        continue;
      }
      const onPath = await nodesAt(front, p.tc);
      let worst: Busy | null = null;
      for (const n of graph.nodes) {
        if (!canGoFirst(n.type, false)) continue;
        const utilisation = onPath.get(n.id)?.utilisation ?? 0;
        if (build(n.id, utilisation, p.seconds) > waitLimit(tc, n.id) && utilisation > (worst?.utilisation ?? 1)) worst = { nodeId: n.id, utilisation };
      }
      if (worst) return cannotKeepUp(tc, worst);
      if (!queues.some((q) => lagCheckOn(tc, q))) continue;
      const all = await nodesAt(graph, p.tc);
      for (const q of queues) {
        const lagCheck = lagCheckOn(tc, q);
        if (!lagCheck) continue;
        const load = await queueLoad(q, onPath, all, p.tc);
        if (build(q, load, p.seconds) >= lagCheck.ms) return { caseLabel: tc.label, label: checkLine(lagCheck), backlog: true, hottest: over([q, ...behind(q)], all) ?? { nodeId: q, utilisation: load } };
      }
    }
    return null;
  };
  const over = (ids: Iterable<string>, nodes: Nodes): Busy | null => {
    const worst = [...ids].map((nodeId) => ({ nodeId, utilisation: nodes.get(nodeId)?.utilisation ?? 0 })).reduce<Busy | null>((a, b) => (a && a.utilisation >= b.utilisation ? a : b), null);
    return worst && worst.utilisation >= 1 ? worst : null;
  };
  const cannotKeepUp = (tc: TestCase, busy: Busy): SteadyMiss => ({ caseLabel: tc.label, label: `${labelOf(busy.nodeId)} can't keep up: work arrives faster than it finishes`, busy, hottest: busy });
  // Follows one operation's calls from the client. `waited`: only those it waits for, so nothing made in the
  // background and nothing behind a queue.
  const walk = (op: string, waited: boolean): Set<string> => {
    const seen = new Set(graph.nodes.filter((n) => n.type === "client").map((n) => n.id));
    for (const at of seen) for (const e of graph.edges) {
      if (e.from === at && (!e.ops || e.ops.includes(op)) && !(waited && (e.async || typeOf.get(at) === "queue"))) seen.add(e.to);
    }
    return seen;
  };
  // The part a check the event run failed is down to: the busiest of those the failing operations wait for,
  // at the highest rate the case reaches. For late work it is the busiest of those that do the work later.
  // Null where no part gave way: a bill goes over budget with every box keeping up.
  const blame = async (tc: TestCase, check: TestCase["invariants"][number], r: SimResult): Promise<Busy | null> => {
    if (check.kind === "monthly_cost_below") return null;
    const late = check.kind === "queue_lag_below";
    const names = tc.load.operations.map((o) => o.name);
    const missed = names.filter((op) => (check.kind === "p99_below" ? (r.ops[op]?.p99Ms ?? 0) >= check.ms : check.kind === "error_rate_below" ? (r.ops[op]?.errorRate ?? 0) > 0 : true));
    const failing = "op" in check && check.op ? [check.op] : missed.length ? missed : names;
    const parts = new Set(failing.flatMap((op) => {
      if (!late) return [...walk(op, true)];
      const put = walk(op, false);
      const later = new Set(graph.edges.flatMap((e) => (put.has(e.from) && (!e.ops || e.ops.includes(op)) && (e.async || typeOf.get(e.to) === "queue") ? [e.to] : [])));
      for (const at of later) for (const e of graph.edges) if (e.from === at && (!e.ops || e.ops.includes(op))) later.add(e.to);
      return [...later];
    }));
    let worst: Busy | null = null;
    const at = phases(tc).map((p) => p.tc);
    for (const phase of at.length ? at : [tc]) {
      if (phase.load.rps <= 0) continue;
      for (const [nodeId, n] of await nodesAt(late ? graph : front, phase)) {
        if (typeOf.get(nodeId) !== "client" && parts.has(nodeId) && n.utilisation > (worst?.utilisation ?? 0)) worst = { nodeId, utilisation: n.utilisation };
      }
    }
    return worst;
  };
  return Object.assign(async (tc: TestCase, drains = false): Promise<SteadyMiss | null> => (await level(tc, drains)) ?? surge(tc), { blame });

  // The rate the case states, held for its whole length.
  async function level(tc: TestCase, drains: boolean): Promise<SteadyMiss | null> {
    const lagged = tc.invariants.some((i) => i.kind === "queue_lag_below");
    const judged = queues.some((q) => lagCheckOn(tc, q));
    const onPath = await nodesAt(front, tc);
    const stuck = over(graph.nodes.filter((n) => canGoFirst(n.type, lagged || drains)).map((n) => n.id), onPath);
    if (stuck) return cannotKeepUp(tc, stuck);
    if (!queues.length || !(judged || drains)) return null;

    const all = await nodesAt(graph, tc);
    if (!judged) {
      const queue = over(queues, all);
      if (queue) return cannotKeepUp(tc, queue);
      const blocked = over(queues.flatMap(behind), all);
      return blocked && cannotKeepUp(tc, blocked);
    }
    for (const q of queues) {
      const path = behind(q);
      const load = await queueLoad(q, onPath, all, tc);
      if (load <= 1) continue;
      const lagCheck = lagCheckOn(tc, q);
      if (!lagCheck) {
        if (drains) return cannotKeepUp(tc, { nodeId: q, utilisation: load });
        continue;
      }
      // The backlog at the end of the load, over the rate it drains at: how long the last message waits.
      const { durationS, burst } = tc.load;
      const extraS = burst ? (burst.multiplier - 1) * Math.max(0, Math.min(burst.durationS, durationS - burst.atS)) : 0;
      const lagMs = ((durationS + extraS) * load - durationS) * 1000;
      if (lagMs < lagCheck.ms) continue;
      return { caseLabel: tc.label, label: checkLine(lagCheck), backlog: true, hottest: over([q, ...path], all) ?? { nodeId: q, utilisation: load } };
    }
    return null;
  }
}

// Every check of every case at `x` times the load, each load run once.
export function loadPoints(graph: DesignGraph, cases: readonly TestCase[], run: Run | Runners, labelOf?: LabelOf) {
  const { simulate, analyse } = runnersOf(run);
  const steady = steadyJudge(graph, analyse, labelOf);
  const p99Check = (tc: TestCase) => tc.invariants.find((i) => i.kind === "p99_below");
  const charted = cases.find(p99Check) ?? cases[0];
  const check = p99Check(charted);
  const limit = check?.kind === "p99_below" ? { ...(check.op && { op: check.op }), ms: check.ms } : null;
  const typeOf = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const seen = new Map<number, LoadPoint>();
  async function pointAt(x: number): Promise<LoadPoint> {
    const known = seen.get(x);
    if (known) return known;
    let p99Ms = 0;
    let failed: FailedCheck | null = null;
    let stuck: Busy | null = null;
    let nodes: SimResult["nodes"] = [];
    for (const tc of cases) {
      if (failed && tc !== charted) continue; // the first miss decides; only the chart still needs its case
      const r = await simulate(graph, scaleLoad(tc, x), DUEL_REQUESTS);
      if (tc === charted) p99Ms = limit?.op ? (r.ops[limit.op]?.p99Ms ?? 0) : side(r).p99Ms;
      const miss = firstFailed(tc, r);
      if (miss && !failed) {
        failed = miss;
        const check = tc.invariants.find((i) => i.id === r.invariants.find((x) => !x.pass)!.id);
        stuck = check ? await steady.blame(scaleLoad(tc, x), check, r) : null;
      } else if (!failed) {
        nodes = [...nodes, ...r.nodes];
        const slow = await steady(scaleLoad(tc, x), true);
        if (slow) {
          const { hottest, ...check } = slow;
          failed = check;
          stuck = hottest;
        }
      }
    }
    // While every check holds, the busiest box of all the cases.
    const top = nodes.filter((n) => canGoFirst(typeOf.get(n.id), false)).reduce<SimResult["nodes"][number] | null>((a, n) => (a && a.utilisation >= n.utilisation ? a : n), null);
    const p: LoadPoint = { x, p99Ms, failed, hottest: failed ? stuck : (top && { nodeId: top.id, utilisation: top.utilisation }) };
    seen.set(x, p);
    return p;
  }
  return { pointAt, seen, limit };
}

// The least load that fails a check, to one step, or null if every check still holds at the top.
export async function breaksAt(pointAt: (x: number) => Promise<LoadPoint>): Promise<number | null> {
  let at: number | null = null;
  if ((await pointAt(gridX(0))).failed) at = gridX(0);
  else if ((await pointAt(gridX(GRID))).failed) {
    let lo = 0;
    let hi = GRID;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if ((await pointAt(gridX(mid))).failed) hi = mid;
      else lo = mid;
    }
    at = gridX(hi);
  }
  return at;
}

export async function breakingPoint(graph: DesignGraph, cases: readonly TestCase[], run: Run | Runners, chartTo = 0, labelOf?: LabelOf): Promise<Break> {
  const { pointAt, seen, limit } = loadPoints(graph, cases, run, labelOf);
  const at = await breaksAt(pointAt);
  // A few more runs where the chart is looked at: up to just past the break and the learner's call.
  const top = Math.min(BREAK.to, Math.max(at ?? BREAK.to, chartTo) * 1.25);
  for (let k = 1; k <= 6; k++) await pointAt(gridX(Math.round((BREAK.from * (top / BREAK.from) ** (k / 6) - BREAK.from) / BREAK.step)));
  return { at, point: seen.get(at ?? BREAK.to)!, limit, points: [...seen.values()].sort((a, b) => a.x - b.x) };
}
