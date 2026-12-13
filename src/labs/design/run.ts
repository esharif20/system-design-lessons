// "Run for real" (GH-92): the learner's whole board, with each box backed by its engine. A seeded
// request trace walks the graph along its edges, so every node sees only what actually reaches it:
// caches run the real eviction engine (../cache.ts), queues the real partitioned log (../queue.ts),
// rate limiters turn away what is over their limit, and everything else counts what arrives. The test's own failures,
// bursts and schedule play out as it goes (./phases.ts). They give behaviour (hits, backlogs, refusals); the model still gives latency, so the simulator runs again with the
// measured hit rates and both results come back. Grading never reads this.
import type { DesignGraph, GraphEdge, GraphNode, Probe, SimResult, TestCase } from "@/src/contracts";
import { analyse, getProfile, simulate } from "@/src/sim";
import { failureTargets } from "@/src/sim/failures";
import { unservedOps } from "@/src/sim/noroute";
import { exponential, hash32, stream } from "@/src/sim/rng";
import { make, zipfKeys, type Policy } from "../cache";
import { keysFor, sizeFor } from "../che";
import { modelHitRate, roundRate, type CacheTraffic } from "../measured";
import { buildModel, counterChecks, type ResolvedEdge } from "@/src/sim/model";
import { QUEUE_LIMITS, runQueue } from "../queue";
import { busy, drainOf, type Arrow, type Change, type Drain } from "./capacity";
import { momentsOf, phaseAt, phasesOf, played, type Moments, type Phase } from "./phases";

// 100,000 requests walk in well under a second in a Worker; the first half warms the caches up.
export const DESIGN_REQUESTS = 100_000;
const MAX_DEPTH = 16;
const MAX_BOXES = 64; // consumers the log runs; more than this share the same drain

export type DesignFault =
  | { kind: "kill"; nodeId: string; instances?: number } // instances absent: the whole node
  | { kind: "slow"; nodeId: string; factor?: number }
  | { kind: "spike"; multiplier?: number };

export type Rates = { reads: number; writes: number }; // per second
// Where a cache's keys and size came from. "size": the problem's keys and the size set on the box, so its
// hit rate is a finding. "keys": the problem's keys, and the size that gives the model's rate. "rate":
// nobody said what the keys are, so they were picked to give the model's rate.
export type CacheBasis = "size" | "keys" | "rate";
export type CacheRun = { hitRate: number; modelHitRate: number; capacity: number; keyspace: number; basis: CacheBasis; policy: Policy };
export type QueueRun = {
  partitions?: number; // Kafka only
  boxes: number; // boxes that take messages
  inHand: number; // messages being worked on at once, at most
  phases: { rate: number; drain: number; held: number; by: Drain["by"] }[]; // messages a second arriving, the most that can be finished, and those held back because a box they need is down
  scaled: boolean; // the log ran one message for several; every figure here is scaled back
  lag: number[]; // messages waiting at each second
  peak: number;
  finalLag: number;
  growing: boolean; // more arrive than can be finished when the test ends
  clearS: number | null; // seconds to clear what is left at the end while as much keeps arriving; null when it never does
  allowedS?: number; // the longest wait the test's own checks allow its messages
  holds: boolean; // those checks pass; with none, it keeps up
};
// One box in one stretch of the test. All a second.
export type BoxPhase = {
  arrived: Rates;
  down: boolean;
  failed: number; // requests it could not take because it was down, less what a queue keeps for it
  refused: number; // rate limiters: turned away
  perInstance?: number[]; // round robin
  capacity?: number; // the most it can serve of what arrived, by the model's speeds
  busy?: number; // arrived over capacity, 1 being full
  catching?: number; // how busy it is while a queue in front works through what piled up before
};
export type NodeRun = {
  id: string;
  type: GraphNode["type"];
  label: string;
  phases: BoxPhase[];
  limit?: { rps: number; perClient: boolean }; // rate limiters that have one
  cache?: CacheRun;
  counter?: "writes" | "limits" | "store"; // a cache box that answers no reads for a store: only written to, a limiter's counts, or holding the data itself
  queue?: QueueRun;
};
// What became of the requests in one stretch, as shares of each operation's.
export type Outcome = { failed: Record<string, number>; refused: Record<string, number>; failedAll: number; refusedAll: number };
export type DesignRun = {
  seed: number;
  requests: number;
  durationS: number;
  fault?: DesignFault;
  phases: (Phase & { edges: Record<string, number>; outcome: Outcome })[]; // edges: calls a second along each
  moments: Moments;
  stranded: string[]; // operations that reach nothing able to serve them
  nodes: NodeRun[];
  expected: Record<string, number>; // how busy the model has each box in a steady test, without a run's chance
  model: SimResult; // the simulator as it stands
  measured: SimResult; // the simulator with the measured hit rates
  notes: string[];
};

const total = (r: Rates) => r.reads + r.writes;
type Params = Record<string, number | undefined>;
const prm = (n: GraphNode) => (n.params ?? {}) as Params;
const profileOf = (n: GraphNode) => getProfile(n.type, n.profile);
const BALANCED = new Set(["load_balancer", "app_server", "worker", "api_gateway"]);
const isCache = (n: GraphNode) => n.type === "cache";

function instancesOf(n: GraphNode): number {
  return Math.max(1, prm(n).instances ?? profileOf(n).defaults.instances);
}

// A limiter's limit and bucket, as the simulator has them (src/sim/model.ts, src/sim/des): the bucket
// holds a tenth of a second of the rate, and at least 5. run.test.ts holds the two to the same share.
const limitOf = (n: GraphNode) => (n.type === "rate_limiter" ? (prm(n).rps ?? profileOf(n).limitRps) : undefined);
const bucketOf = (limit: number) => Math.max(5, limit * 0.1);

// Edges a request of this operation takes out of a node, grouped by `order`, ascending.
function outGroups(edges: GraphEdge[], from: string, op: string): GraphEdge[][] {
  const mine = edges.filter((e) => e.from === from && (!e.ops || e.ops.includes(op)));
  const orders = [...new Set(mine.map((e) => e.order ?? 0))].sort((a, b) => a - b);
  return orders.map((o) => mine.filter((e) => (e.order ?? 0) === o));
}

// onProgress: 0 to 1, about twenty times over the walk (the first 70%), then after each model run.
export type RunOptions = { traffic?: CacheTraffic; fault?: DesignFault; requests?: number; policy?: Partial<Record<string, Policy>>; onProgress?: (share: number) => void; simMaxRequests?: number };

export function runForReal(graph: DesignGraph, testCase: TestCase, seed: number, opts: RunOptions = {}): DesignRun {
  const known = opts.traffic;
  const N = opts.requests ?? DESIGN_REQUESTS;
  const warm = Math.floor(N / 2);
  const fault = opts.fault;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const notes: string[] = [];
  const tc = played(testCase, fault);
  const phases = phasesOf(graph, tc, (id) => { const n = byId.get(id)!; return BALANCED.has(n.type) ? instancesOf(n) : 1; });
  // Every stretch gets the same number of requests, so a short one is measured as well as a long one.
  const phaseOf = (i: number) => (i < warm ? 0 : Math.min(phases.length - 1, Math.floor(((i - warm) * phases.length) / (N - warm))));

  const ops = tc.load.operations;
  const pickOp = stream(seed, "design:ops");
  const hitDraw = stream(seed, "design:cdn");

  // A cache earns a hit rate only where a miss has somewhere to go. One that is only written to (a
  // counter), keeps a limiter's counts, or holds the data itself has none, and is counted as a store.
  const resolved = buildModel(graph);
  const typeOf = (id: string) => byId.get(id)?.type;
  const checks = new Set(ops.flatMap((o) => [...counterChecks(graph.edges.filter((e) => !e.ops || e.ops.includes(o.name)), typeOf)]));
  const counterOf = (n: GraphNode): NodeRun["counter"] => {
    if (!isCache(n)) return undefined;
    const into = graph.edges.filter((e) => e.to === n.id);
    if (into.length && into.every((e) => checks.has(e.id))) return "limits";
    if (!into.some((e) => ops.some((o) => o.kind === "read" && (!e.ops || e.ops.includes(o.name))))) return "writes";
    return missesTo(graph, n.id).length ? undefined : "store";
  };
  const counters = new Map(graph.nodes.flatMap((n) => { const c = counterOf(n); return c ? [[n.id, c] as const] : []; }));

  // Real caches, one per cache node. The problem's own keys are one stream that every cache sees. Picked
  // keys are a stream for each, since each has a rate of its own to give. Both start with the most read
  // keys held: a big cache would not fill in the first half of the run.
  const shared = known && graph.nodes.some((n) => isCache(n) && !counters.has(n.id)) ? zipfKeys(known.keyspace, known.skew, N, seed, known.shiftEvery) : undefined;
  const caches = new Map<string, { keys: Int32Array; access(k: number): boolean }>();
  const cacheRuns = new Map<string, CacheRun & { hits: number; reads: number }>();
  for (const n of graph.nodes.filter((n) => isCache(n) && !counters.has(n.id))) {
    const rateOf = modelHitRate(n);
    const set = prm(n).capacityKeys;
    const basis: CacheBasis = !known ? "rate" : set === undefined ? "keys" : "size";
    const picked = known ? { keyspace: known.keyspace, size: Math.min(known.keyspace, set ?? sizeFor(known, rateOf)) } : keysFor(rateOf);
    const keys = shared ?? zipfKeys(picked.keyspace, keysFor(rateOf).skew, N, hash32(n.id, seed));
    const policy = opts.policy?.[n.id] ?? "lru";
    const real = make(policy, Math.max(1, picked.size), picked.keyspace);
    for (let k = picked.size - 1; k >= 0; k--) real.access(k);
    caches.set(n.id, { keys, access: (k) => picked.size > 0 && real.access(k) });
    cacheRuns.set(n.id, { hitRate: 0, modelHitRate: rateOf, capacity: picked.size, keyspace: picked.keyspace, basis, policy, hits: 0, reads: 0 });
    const held = `${picked.size.toLocaleString("en-GB")} of ${picked.keyspace.toLocaleString("en-GB")} keys`;
    if (basis === "rate") notes.push(`${n.label ?? n.id}: the problem doesn't say how its keys are read, so the replay picked keys that give the model's ${pct(rateOf)}. It holds ${held}.`);
    if (basis === "keys") notes.push(`${n.label ?? n.id}: no size set, so it holds ${held}, ${known?.shiftEvery ? `enough for the model's ${pct(rateOf)} if the same keys stayed popular. Here they change as the test runs.` : `which gives the model's ${pct(rateOf)}.`} Set a size to see what that earns.`);
  }

  // Rate limiters run on the requests' own clock: random arrivals at the test's rate, as in the simulator.
  const limits = new Map(graph.nodes.flatMap((n) => { const l = limitOf(n); return l === undefined ? [] : [[n.id, l] as const]; }));
  const buckets = new Map<string, { tokens: number; at: number }>();
  const arrivals = stream(seed, "design:arrivals");
  const callers = stream(seed, "design:callers");
  let clock = 0; // seconds
  const takeToken = (id: string, limit: number, caller: string) => {
    const key = `${id}#${caller}`;
    const b = buckets.get(key) ?? { tokens: bucketOf(limit), at: 0 };
    b.tokens = Math.min(bucketOf(limit), b.tokens + (clock - b.at) * limit);
    b.at = clock;
    buckets.set(key, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  };

  // Counts for each stretch, by operation, over the measured requests only.
  const zero = () => ops.map(() => 0);
  type Count = { calls: number[]; failed: number[]; refused: number[]; held: number[]; inst: number[]; via: Map<string, number[]> };
  const fresh = (n: GraphNode): Count => ({ calls: zero(), failed: zero(), refused: zero(), held: zero(), via: new Map(), inst: new Array(BALANCED.has(n.type) ? instancesOf(n) : 0).fill(0) });
  const counts = phases.map(() => new Map(graph.nodes.map((n) => [n.id, fresh(n)])));
  // Along each edge, by the queue the request last waited in ("" for none).
  const edgeCounts = phases.map(() => new Map<string, Map<string, number[]>>());
  const drawn = phases.map(zero);
  const failed = phases.map(zero);
  const refusals = phases.map(zero);
  // Cache lookups with a way round them, and a limiter's counts: with that cache down, the caller goes on
  // without it, as in the simulator. Any other call to a box that is down fails.
  const excused = new Set([...checks, ...graph.edges.flatMap((e) => (e.missOf ? [e.missOf] : []))]);
  const rr = new Map<string, number>(); // round-robin pointers, by node (instances) and node+order (targets)
  const turn = (key: string, n: number) => {
    const i = rr.get(key) ?? 0;
    rr.set(key, i + 1);
    return i % n;
  };

  const clients = graph.nodes.filter((n) => n.type === "client");
  const starts = clients.length ? clients : graph.nodes.filter((n) => !graph.edges.some((e) => e.to === n.id)).slice(0, 1);
  if (!starts.length) notes.push("No client on the board, so nothing sends requests.");

  // A rare operation is drawn more often than it comes, and counted for less, so a short stretch still sees
  // it. Not where a limiter counts requests: there the mix has to be the real one.
  const draws = phases.map((p) => (limits.size ? p.rates : p.rates.map((x) => (x > 0 ? Math.max(x, p.rps * 0.02) : 0))));
  const step = Math.max(1, Math.floor(N / 20));
  type Reply = { ok: boolean; missed: boolean; down?: boolean; refused?: boolean };
  for (let i = 0; i < N; i++) {
    if (opts.onProgress && i % step === 0) opts.onProgress((0.7 * i) / N);
    const measured = i >= warm;
    const phase = phaseOf(i);
    const now = phases[phase];
    const odds = draws[phase];
    let u = pickOp() * odds.reduce((a, b) => a + b, 0);
    const drawnOp = odds.findIndex((x) => (u -= x) < 0);
    const o = drawnOp < 0 ? odds.findLastIndex((x) => x > 0) : drawnOp;
    if (o < 0) continue; // no traffic in this stretch
    const op = ops[o];
    let caller = ""; // whose limit it counts against, where the load says how many callers there are
    if (limits.size) {
      clock += exponential(arrivals, 1 / now.rps);
      if (op.clients !== undefined) caller = `${op.name}:${Math.floor(callers() * op.clients)}`;
    }
    const c = counts[phase];
    let lost = false; // work the caller did not wait for, that nothing will do
    const add = (xs: number[]) => {
      if (measured) xs[o]++;
    };

    const addVia = (xs: Map<string, number[]>, via: string) => {
      if (!measured) return;
      if (!xs.has(via)) xs.set(via, zero());
      add(xs.get(via)!);
    };

    const visit = (id: string, depth: number, via: string): Reply => {
      const n = byId.get(id);
      if (!n || depth > MAX_DEPTH) return { ok: true, missed: false };
      const cn = c.get(id)!;
      add(cn.calls);
      addVia(cn.via, via);
      if (now.down.includes(id)) {
        if (!via) add(cn.failed); // a queue keeps what it could not deliver
        return { ok: false, missed: false, down: true };
      }
      const limit = limits.get(id);
      if (limit !== undefined && !takeToken(id, limit, caller)) {
        add(cn.refused);
        return { ok: false, missed: false, refused: true };
      }
      if (cn.inst.length) {
        const k = turn(id, cn.inst.length - (now.dead[id] ?? 0));
        if (measured) cn.inst[k]++;
      }
      let missed = false;
      if (isCache(n)) {
        if (op.kind === "read" && caches.has(id)) {
          const cache = caches.get(id)!;
          const hit = cache.access(cache.keys[i]);
          const cr = cacheRuns.get(id)!;
          if (measured) {
            cr.reads++;
            if (hit) cr.hits++;
          }
          if (hit) return { ok: true, missed: false };
        }
        missed = true;
      } else if (n.type === "cdn") {
        // No engine for a CDN: its hit rate stays the model's.
        if (op.kind === "read" && hitDraw() < modelHitRate(n)) return { ok: true, missed: false };
        missed = true;
      }
      const isQueue = n.type === "queue";
      const via2 = isQueue ? id : via;
      let bad: Reply | undefined;
      const missedEdges = new Set<string>();
      for (const group of outGroups(graph.edges, id, op.name)) {
        let calls = group.filter((e) => !e.missOf || missedEdges.has(e.missOf));
        // A load balancer sends each request to one of its targets in turn, skipping any that are down.
        if (n.type === "load_balancer" && calls.length > 1) {
          const up = calls.filter((e) => !now.down.includes(e.to));
          const pool = up.length ? up : calls;
          calls = [pool[turn(`${id}#${group[0].order ?? 0}`, pool.length)]];
        }
        for (const e of calls) {
          for (let f = 0; f < (e.fanout ?? 1); f++) {
            if (!edgeCounts[phase].has(e.id)) edgeCounts[phase].set(e.id, new Map());
            addVia(edgeCounts[phase].get(e.id)!, via2);
            const r = visit(e.to, depth + 1, via2);
            const around = r.down && excused.has(e.id);
            if (r.missed || around) missedEdges.add(e.id);
            if (r.ok || around) continue;
            if (e.async) lost = true;
            else bad ??= r;
          }
        }
        if (bad) break; // a failed call ends the request here, so later arrows never run
      }
      // A queue has already answered. What it cannot deliver because a box is down, it keeps for later.
      if (isQueue) {
        if (bad?.down) add(cn.held);
        return { ok: true, missed: false };
      }
      return bad ? { ...bad, missed } : { ok: true, missed };
    };
    const r = visit(starts[i % Math.max(1, starts.length)]?.id ?? "", 0, "");
    if (!measured) continue;
    drawn[phase][o]++;
    if (r.refused) refusals[phase][o]++;
    else if (!r.ok || lost) failed[phase][o]++;
  }

  // Requests a second. Each operation's count is scaled by its own rate over how often it was drawn, so
  // the first box sees exactly the test's traffic.
  const weight = phases.map((p, i) => p.rates.map((x, o) => (drawn[i][o] ? x / drawn[i][o] : 0)));
  const kinds = (p: number, xs: number[]): Rates => {
    const out = { reads: 0, writes: 0 };
    xs.forEach((x, o) => (out[ops[o].kind === "read" ? "reads" : "writes"] += x * weight[p][o]));
    return out;
  };
  const rate = (p: number, xs: number[]) => total(kinds(p, xs));
  const changeOf = (p: number) => (id: string): Change => ({
    slow: phases[p].slow[id] ?? 1,
    alive: phases[p].down.includes(id) ? 0 : 1 - (phases[p].dead[id] ?? 0) / instancesOf(byId.get(id)!),
  });
  // What passes when each queue hands on only its share: `flow` is how much of a queue's messages gets
  // through, less than 1 where they arrive faster than they can be finished.
  type Flow = (queueId: string) => number;
  const through = (p: number, vias: Map<string, number[]> | undefined, flow: Flow): Rates => {
    const out = { reads: 0, writes: 0 };
    for (const [via, xs] of vias ?? []) {
      const k = kinds(p, xs);
      const f = via ? flow(via) : 1;
      out.reads += k.reads * f;
      out.writes += k.writes * f;
    }
    return out;
  };
  // Each box's own reads and writes, arrow by arrow, at its own speed: a store that only takes writes is
  // not judged by the whole load's mix.
  const edgesInto = new Map(graph.nodes.map((n) => [n.id, [...resolved.out.values()].flat().filter((e: ResolvedEdge) => e.to === n.id)]));
  const busyOf = (p: number, id: string, flow: Flow) => busy(resolved.nodes.get(id)!, edgesInto.get(id)!.map((edge): Arrow => ({ edge, ...through(p, edgeCounts[p].get(edge.id), flow) })), changeOf(p)(id));

  // How fast each queue drains in each stretch. Queues share boxes, so it is worked out twice: first as if
  // each were alone, then with the others handing on what that lets them.
  const queues = graph.nodes.filter((n) => n.type === "queue");
  const queuePhases = phases.map((_, p) => {
    const load = new Map(queues.map((q) => [q.id, rate(p, counts[p].get(q.id)!.calls)]));
    const drainsWith = (flowBut: (but: string) => Flow) =>
      new Map(queues.map((q): [string, Drain] => {
        const all = load.get(q.id)!;
        const calls = counts[p].get(q.id)!.calls;
        const mix = ops.map((o, i) => ({ name: o.name, kind: o.kind, share: all ? (calls[i] * weight[p][i]) / all : 0 })).filter((o) => o.share > 0);
        return [q.id, drainOf(resolved, q.id, mix, all, (id) => { const direct = busyOf(p, id, () => 0); return { direct, queued: Math.max(0, busyOf(p, id, flowBut(q.id)) - direct) }; }, changeOf(p))];
      }));
    const passing = (drains: Map<string, Drain>): Flow => (id) => Math.min(1, (drains.get(id)?.perSecond ?? Infinity) / Math.max(1e-9, load.get(id) ?? 0));
    const alone = passing(drainsWith(() => () => 0));
    const drains = drainsWith((but) => (id) => (id === but ? 0 : alone(id)));
    return { load, drains, flow: passing(drains) };
  });
  const queueRuns = new Map(queues.map((q) => [q.id, queueRun(q, phases, queuePhases.map((x, p) => ({ messages: x.load.get(q.id)!, held: rate(p, counts[p].get(q.id)!.held), drain: x.drains.get(q.id)! })), tc.load.durationS, seed)]));
  // While a queue works through what piled up before a stretch began, it hands on all it can.
  const piled = (p: number, id: string) => { const q = queueRuns.get(id)!; return p > 0 && waitingAt(q, phases[p].from) > Math.max(1, q.phases[p].rate) && !q.phases[p].held; };

  const nodes: NodeRun[] = graph.nodes.map((n) => {
    const run: NodeRun = {
      id: n.id,
      type: n.type,
      label: n.label ?? n.id,
      phases: phases.map((_, p): BoxPhase => {
        const x = counts[p].get(n.id)!;
        const { flow, load, drains } = queuePhases[p];
        const arrived = through(p, x.via, flow);
        const down = phases[p].down.includes(n.id);
        const works = n.type !== "client" && n.type !== "queue" && !down;
        const full = works ? busyOf(p, n.id, flow) : 0;
        const late = [...x.via.keys()].filter((id) => id && piled(p, id));
        const catching = works && late.length ? busyOf(p, n.id, (id) => (late.includes(id) ? drains.get(id)!.perSecond / Math.max(1e-9, load.get(id)!) : flow(id))) : 0;
        const inst = x.inst.reduce((a, b) => a + b, 0);
        return {
          arrived,
          down,
          failed: rate(p, x.failed),
          refused: rate(p, x.refused),
          ...(inst ? { perInstance: x.inst.map((k) => (k / inst) * total(arrived)) } : {}),
          ...(full > 0 ? { busy: full, capacity: total(arrived) / full } : {}),
          ...(catching > full * 1.02 ? { catching: Math.min(Math.max(1, full), catching) } : {}),
        };
      }),
    };
    const limit = limits.get(n.id);
    if (limit !== undefined) run.limit = { rps: limit, perClient: ops.some((o) => o.clients !== undefined) };
    const counter = counters.get(n.id);
    if (counter) run.counter = counter;
    const cr = cacheRuns.get(n.id);
    if (cr) {
      const { hits, reads, ...rest } = cr;
      run.cache = { ...rest, hitRate: reads ? hits / reads : 0 };
      if (phases.some((p) => p.down.includes(n.id)) && !phases.at(-1)!.down.includes(n.id)) notes.push(`${run.label}: it comes back with the keys it had. A cache kept only in memory would come back empty, and miss more until it filled.`);
    }
    const queue = queueRuns.get(n.id);
    if (queue) run.queue = queue;
    return run;
  });

  // The model again, with each cache's measured hit rate in place of its assumed one.
  const measuredGraph: DesignGraph = {
    ...graph,
    nodes: graph.nodes.map((n) => {
      const cr = nodes.find((r) => r.id === n.id)?.cache;
      return cr ? { ...n, params: { ...n.params, hitRate: roundRate(cr.hitRate) } } : n;
    }),
  };
  opts.onProgress?.(0.7);
  const sim = { seed, ...(opts.simMaxRequests ? { maxRequests: opts.simMaxRequests } : {}) };
  const model = simulate(graph, tc, sim);
  opts.onProgress?.(0.85);
  const measuredResult = simulate(measuredGraph, tc, sim);
  // A queue may be there to take in a surge and work it off afterwards, so a backlog is judged by the wait
  // the test allows, as the checks judge it, not by whether more arrives than is finished.
  for (const n of nodes) {
    const q = n.queue;
    if (!q) continue;
    const carries = new Set(ops.filter((_, o) => counts.some((c) => c.get(n.id)!.calls[o] > 0)).map((o) => o.name));
    const mine = tc.invariants.flatMap((i) => (i.kind === "queue_lag_below" && (i.op === undefined || carries.has(i.op)) ? [i] : []));
    if (!mine.length) continue;
    q.allowedS = Math.min(...mine.map((i) => i.ms)) / 1000;
    const filled = q.growing || q.lag.some((x, s) => x > Math.max(1, q.phases[phaseAt(phases, s)].rate));
    q.holds = !filled || mine.every((i) => model.invariants.find((r) => r.id === i.id)?.pass !== false);
  }
  opts.onProgress?.(1);

  const outcome = (p: number): Outcome => {
    const share = (xs: number[][]) => Object.fromEntries(ops.map((o, i) => [o.name, drawn[p][i] ? xs[p][i] / drawn[p][i] : 0]));
    return { failed: share(failed), refused: share(refusals), failedAll: phases[p].rps ? rate(p, failed[p]) / phases[p].rps : 0, refusedAll: phases[p].rps ? rate(p, refusals[p]) / phases[p].rps : 0 };
  };
  return {
    seed,
    requests: N,
    durationS: tc.load.durationS,
    fault,
    phases: phases.map((p, i) => ({ ...p, outcome: outcome(i), edges: Object.fromEntries(graph.edges.map((e) => [e.id, total(through(i, edgeCounts[i].get(e.id), queuePhases[i].flow))])) })),
    moments: momentsOf(phases),
    stranded: unservedOps(graph, tc).map((u) => u.op),
    nodes,
    expected: Object.fromEntries(analyse(graph, tc).nodes.map((n) => [n.id, n.utilisation])),
    model,
    measured: measuredResult,
    notes,
  };
}

// The real log over the test. One consumer a box, as Kafka has it, and each finishes its share of what the
// queue can drain. The log runs at most 1,000 messages a second: above that each of its messages stands
// for several, and the backlog is scaled back up.
function queueRun(n: GraphNode, phases: Phase[], at: { messages: number; held: number; drain: Drain }[], seconds: number, seed: number): QueueRun {
  const boxes = Math.min(MAX_BOXES, Math.max(...at.map((a) => a.drain.boxes)));
  const each = Math.max(1, Math.max(...at.map((a) => a.messages)) / QUEUE_LIMITS.rate);
  // A stretch with no messages says nothing about the speed, so it keeps its neighbour's.
  const known = at.find((a) => a.messages > 0);
  let last = known?.drain;
  const drains = at.map((a) => (a.messages > 0 ? (last = a.drain) : (last ?? a.drain)));
  const pace = at.map((a, p) => ({ rate: a.messages / each, processMs: drains[p].perSecond > 0 ? (boxes * 1000 * each) / drains[p].perSecond : Infinity, held: a.messages ? a.held / a.messages : 0 }));
  const r = runQueue({ partitions: boxes, consumers: boxes, rate: pace[0].rate, processMs: pace[0].processMs, assignor: "range", hot: false, dlq: false, backlog: 0, keys: 100_000 }, [], seed, seconds, (t) => pace[phaseAt(phases, t)]);
  const lag: number[] = [];
  for (const s of r.samples) lag[Math.floor(s.t)] ??= Math.round(s.waiting * each);
  const { partitions } = prm(n);
  const end = at.length - 1;
  const finalLag = lag.at(-1) ?? 0;
  const spareRate = drains[end].perSecond - at[end].messages;
  return {
    ...(n.profile === "kafka" ? { partitions: partitions ?? profileOf(n).defaults.instances } : {}),
    boxes,
    inHand: prm(n).consumers ?? profileOf(n).defaults.consumers,
    phases: at.map((a, p) => ({ rate: a.messages, held: a.held, drain: drains[p].perSecond, by: drains[p].by })),
    scaled: each > 1,
    lag,
    peak: Math.max(0, ...lag),
    finalLag,
    growing: spareRate < 0 || at[end].held > 0,
    holds: !(spareRate < 0 || at[end].held > 0),
    clearS: spareRate > 0 && !at[end].held ? finalLag / spareRate : null,
  };
}

// Messages waiting at a moment of the test.
export const waitingAt = (q: QueueRun, s: number): number => {
  const i = Math.max(0, Math.min(q.lag.length - 1, s));
  const a = q.lag[Math.floor(i)] ?? 0;
  return a + ((q.lag[Math.ceil(i)] ?? a) - a) * (i % 1);
};

// Where a cache's misses go: the arrows out of it, and those the caller takes when it misses.
export function missesTo(graph: DesignGraph, cacheId: string): string[] {
  const into = new Set(graph.edges.filter((e) => e.to === cacheId).map((e) => e.id));
  return [...new Set(graph.edges.filter((e) => e.from === cacheId || (e.missOf !== undefined && into.has(e.missOf))).map((e) => e.to))];
}

// A Break it probe as a fault on this board: its first failure on a node the board has, else its burst.
export function faultFromProbe(graph: DesignGraph, probe: Pick<Probe, "failures" | "burst">): DesignFault | null {
  for (const f of probe.failures) {
    const n = graph.nodes.find((x) => x.id === failureTargets(graph, f)[0]);
    if (!n) continue;
    if (f.kind === "slow") return { kind: "slow", nodeId: n.id, factor: f.factor };
    return { kind: "kill", nodeId: n.id, instances: f.instances };
  }
  return probe.burst ? { kind: "spike", multiplier: probe.burst.multiplier } : null;
}

// The three faults the run bar offers, on this board: the first app server (else any node with
// instances) to kill, the first database to slow, and a 10x spike.
export function faultChoices(graph: DesignGraph, labelOf: (id: string) => string = (id) => graph.nodes.find((n) => n.id === id)?.label ?? id): { id: string; label: string; fault: DesignFault }[] {
  const out: { id: string; label: string; fault: DesignFault }[] = [];
  const kill = graph.nodes.find((n) => n.type === "app_server") ?? graph.nodes.find((n) => n.type !== "client");
  if (kill) {
    const many = BALANCED.has(kill.type) && instancesOf(kill) > 1;
    out.push({ id: "kill", label: `Kill ${many ? "one instance of " : ""}${labelOf(kill.id)}`, fault: { kind: "kill", nodeId: kill.id, ...(many ? { instances: 1 } : {}) } });
  }
  out.push({ id: "spike", label: "10× traffic spike", fault: { kind: "spike", multiplier: 10 } });
  const db = graph.nodes.find((n) => n.type === "database");
  if (db) out.push({ id: "slow", label: `Slow ${labelOf(db.id)} (10×)`, fault: { kind: "slow", nodeId: db.id, factor: 10 } });
  return out;
}

const pct = (r: number) => `${Math.round(r * 100)}%`;
