// "Run for real" (GH-92): the learner's whole board, with each box backed by its engine. A seeded
// request trace walks the graph along its edges, so every node sees only what actually reaches it:
// caches run the real eviction engine (../cache.ts), queues the real partitioned log (../queue.ts),
// rate limiters turn away what is over their limit, and everything else counts what arrives. They give behaviour (hits,
// evictions, lag, redelivery); the model still gives latency, so the simulator runs again with the
// measured hit rates and both results come back. Grading never reads this.
import type { DesignGraph, GraphEdge, GraphNode, Probe, SimResult, TestCase } from "@/src/contracts";
import { getProfile, simulate } from "@/src/sim";
import { failureTargets } from "@/src/sim/failures";
import { exponential, hash32, stream } from "@/src/sim/rng";
import { make, zipfKeys, type Policy } from "../cache";
import { keysFor, sizeFor } from "../che";
import { modelHitRate, roundRate, type CacheTraffic } from "../measured";
import { buildModel, counterChecks, type ResolvedEdge } from "@/src/sim/model";
import { QUEUE_LIMITS, runQueue } from "../queue";
import { busy, drainOf, type Arrow, type Change, type Drain } from "./capacity";

// 100,000 requests walk in well under a second in a Worker; the first half warms the caches up.
export const DESIGN_REQUESTS = 100_000;
// The fault lands this far into the measured window, as in the Break it replay (src/scenario/breakScene.ts).
export const FAULT_AT = 0.15;
export const QUEUE_SECONDS = 30;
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
  rate: number; // messages a second arriving
  drain: number; // messages a second that can be finished
  by: Drain["by"]; // what sets the drain
  scaled: boolean; // the log ran one message for several; every figure here is scaled back
  lag: number[]; // messages waiting at each second
  growing: boolean;
  finalLag: number;
};
export type NodeRun = {
  id: string;
  type: GraphNode["type"];
  label: string;
  arrived: Rates; // before the fault (or the whole run with none)
  passed: number; // calls a second it made along its edges
  failed: number; // requests a second it could not take (it was down)
  refused?: number; // rate limiters: requests a second turned away
  limit?: { rps: number; perClient: boolean }; // rate limiters that have one
  after?: { arrived: Rates; passed: number; failed: number; refused?: number }; // after the fault
  perInstance?: number[]; // requests a second per instance (round robin), after the fault when one is set
  capacity?: number; // requests a second the model says it can serve, for the capacity bar
  cache?: CacheRun;
  counter?: "writes" | "limits" | "store"; // a cache box that answers no reads for a store: only written to, a limiter's counts, or holding the data itself
  queue?: QueueRun;
  down: boolean; // the fault took the whole node down
};
export type DesignRun = {
  seed: number;
  requests: number;
  rps: number;
  fault?: DesignFault;
  nodes: NodeRun[];
  edges: Record<string, number>; // calls a second along each edge, after the fault when one is set
  edgesBefore: Record<string, number>; // the same before the fault (equal to edges with none)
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
  const faultFrom = warm + Math.floor((N - warm) * FAULT_AT);
  const fault = opts.fault;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const notes: string[] = [];

  const ops = testCase.load.operations;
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
    if (basis === "keys") notes.push(`${n.label ?? n.id}: no size set, so it holds ${held}, which gives the model's ${pct(rateOf)}. Set a size to see what that earns.`);
  }

  // Rate limiters run on the requests' own clock: random arrivals at the test's rate, as in the simulator.
  const limits = new Map(graph.nodes.flatMap((n) => { const l = limitOf(n); return l === undefined ? [] : [[n.id, l] as const]; }));
  const buckets = new Map<string, { tokens: number; at: number }>();
  const arrivals = stream(seed, "design:arrivals");
  const callers = stream(seed, "design:callers");
  const perSecond = [testCase.load.rps, testCase.load.rps * (fault?.kind === "spike" ? (fault.multiplier ?? 10) : 1)];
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

  // Which instances (or, for a load balancer, which targets) are down after the fault.
  const deadInstances = new Map<string, number>();
  const downAfter = new Set<string>();
  if (fault?.kind === "kill") {
    const n = byId.get(fault.nodeId);
    if (n) {
      const all = instancesOf(n);
      const k = fault.instances ?? all;
      if (BALANCED.has(n.type) && k < all) deadInstances.set(n.id, k);
      else downAfter.add(n.id);
    }
  }

  // Counters: [phase 0 before the fault, phase 1 after], only over the measured window.
  type Count = { reads: number; writes: number; passed: number; failed: number; refused: number; inst: number[]; ops: number[] };
  const fresh = (n: GraphNode): Count => ({ reads: 0, writes: 0, passed: 0, failed: 0, refused: 0, ops: ops.map(() => 0), inst: new Array(BALANCED.has(n.type) ? instancesOf(n) : 0).fill(0) });
  const counts = [new Map(graph.nodes.map((n) => [n.id, fresh(n)])), new Map(graph.nodes.map((n) => [n.id, fresh(n)]))];
  const edgeCounts = [new Map<string, number>(), new Map<string, number>()];
  const edgeReads = [new Map<string, number>(), new Map<string, number>()];
  const rr = new Map<string, number>(); // round-robin pointers, by node (instances) and node+order (targets)
  const turn = (key: string, n: number) => {
    const i = rr.get(key) ?? 0;
    rr.set(key, i + 1);
    return i % n;
  };

  const clients = graph.nodes.filter((n) => n.type === "client");
  const starts = clients.length ? clients : graph.nodes.filter((n) => !graph.edges.some((e) => e.to === n.id)).slice(0, 1);
  if (!starts.length) notes.push("No client on the board, so nothing sends requests.");

  const step = Math.max(1, Math.floor(N / 20));
  for (let i = 0; i < N; i++) {
    if (opts.onProgress && i % step === 0) opts.onProgress((0.7 * i) / N);
    const measured = i >= warm;
    const phase = fault && i >= faultFrom ? 1 : 0;
    let u = pickOp();
    const op = ops.find((o) => (u -= o.share) < 0) ?? ops[ops.length - 1];
    let caller = ""; // whose limit it counts against, where the load says how many callers there are
    if (limits.size) {
      clock += exponential(arrivals, 1 / perSecond[phase]);
      if (op.clients !== undefined) caller = `${op.name}:${Math.floor(callers() * op.clients)}`;
    }
    const c = counts[phase];

    // Returns whether the call succeeded and whether it missed (a cache that went on downstream).
    const visit = (id: string, depth: number): { ok: boolean; missed: boolean } => {
      const n = byId.get(id);
      if (!n || depth > MAX_DEPTH) return { ok: true, missed: false };
      const cn = c.get(id)!;
      const down = phase === 1 && downAfter.has(id);
      if (measured) {
        if (op.kind === "read") cn.reads++;
        else cn.writes++;
        cn.ops[ops.indexOf(op)]++;
      }
      // A cache that is down is a miss for everyone: cache-aside callers fall through to the store.
      if (down && !isCache(n)) {
        if (measured) cn.failed++;
        return { ok: false, missed: false };
      }
      const limit = limits.get(id);
      if (limit !== undefined && !takeToken(id, limit, caller)) {
        if (measured) cn.refused++;
        return { ok: false, missed: false };
      }
      if (cn.inst.length) {
        const dead = phase === 1 ? (deadInstances.get(id) ?? 0) : 0;
        const alive = cn.inst.length - dead;
        if (measured) cn.inst[turn(id, alive)]++;
        else turn(id, alive);
      }
      let missed = false;
      if (isCache(n)) {
        if (op.kind === "read" && !down && caches.has(id)) {
          const cache = caches.get(id)!;
          const hit = cache.access(cache.keys[i]);
          const cr = cacheRuns.get(id)!;
          if (measured && phase === 0) {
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
      let ok = true;
      const missedEdges = new Set<string>();
      for (const group of outGroups(graph.edges, id, op.name)) {
        let calls = group.filter((e) => !e.missOf || missedEdges.has(e.missOf));
        // A load balancer sends each request to one of its targets in turn, skipping any that are down.
        if (n.type === "load_balancer" && calls.length > 1) {
          const up = calls.filter((e) => !(phase === 1 && downAfter.has(e.to)));
          const pool = up.length ? up : calls;
          calls = [pool[turn(`${id}#${group[0].order ?? 0}`, pool.length)]];
        }
        for (const e of calls) {
          for (let f = 0; f < (e.fanout ?? 1); f++) {
            if (measured) {
              cn.passed++;
              edgeCounts[phase].set(e.id, (edgeCounts[phase].get(e.id) ?? 0) + 1);
              if (op.kind === "read") edgeReads[phase].set(e.id, (edgeReads[phase].get(e.id) ?? 0) + 1);
            }
            const r = visit(e.to, depth + 1);
            if (r.missed) missedEdges.add(e.id);
            if (!e.async && byId.get(id)?.type !== "queue") ok &&= r.ok;
          }
        }
        if (!ok) break; // a failed call ends the request here, so later arrows never run
      }
      return { ok, missed };
    };
    visit(starts[i % Math.max(1, starts.length)]?.id ?? "", 0);
  }

  // Requests a second for each phase. A spike multiplies the arrival rate after the fault.
  const rps = testCase.load.rps;
  const spike = fault?.kind === "spike" ? (fault.multiplier ?? 10) : 1;
  const span = [Math.max(1, (fault ? faultFrom : N) - warm), Math.max(1, N - faultFrom)];
  const rate = (phase: number, x: number) => (x / span[phase]) * rps * (phase === 1 ? spike : 1);
  const slowFactor = (id: string) => (fault?.kind === "slow" && fault.nodeId === id ? (fault.factor ?? 10) : 1);
  const finalPhase = fault ? 1 : 0;
  const changeOf = (id: string): Change => {
    const n = byId.get(id)!;
    return { slow: slowFactor(id), alive: downAfter.has(id) ? 0 : 1 - (deadInstances.get(id) ?? 0) / instancesOf(n) };
  };
  // Each box's own reads and writes, arrow by arrow, at its own speed: a store that only takes writes is
  // not judged by the whole load's mix.
  const arrowsInto = (id: string): Arrow[] =>
    [...resolved.out.values()].flat().filter((e: ResolvedEdge) => e.to === id).map((edge) => {
      const reads = edgeReads[finalPhase].get(edge.id) ?? 0;
      return { edge, reads: rate(finalPhase, reads), writes: rate(finalPhase, (edgeCounts[finalPhase].get(edge.id) ?? 0) - reads) };
    });
  const busyNow = (id: string) => busy(resolved.nodes.get(id)!, arrowsInto(id), changeOf(id));

  const nodes: NodeRun[] = graph.nodes.map((n) => {
    const at = (p: number) => {
      const x = counts[p].get(n.id)!;
      return { arrived: { reads: rate(p, x.reads), writes: rate(p, x.writes) }, passed: rate(p, x.passed), failed: rate(p, x.failed), ...(limits.has(n.id) ? { refused: rate(p, x.refused) } : {}) };
    };
    const before = at(0);
    const x = counts[finalPhase].get(n.id)!;
    const run: NodeRun = { id: n.id, type: n.type, label: n.label ?? n.id, ...before, down: downAfter.has(n.id), ...(fault ? { after: at(1) } : {}) };
    if (x.inst.length) run.perInstance = x.inst.map((k) => rate(finalPhase, k));
    const limit = limits.get(n.id);
    if (limit !== undefined) run.limit = { rps: limit, perClient: ops.some((o) => o.clients !== undefined) };
    const counter = counters.get(n.id);
    if (counter) run.counter = counter;
    const all = total(arrowsInto(n.id).reduce((t, a) => ({ reads: t.reads + a.reads, writes: t.writes + a.writes }), { reads: 0, writes: 0 }));
    const full = n.type === "client" || n.type === "queue" ? 0 : busyNow(n.id);
    if (full > 0) run.capacity = all / full;
    const cr = cacheRuns.get(n.id);
    if (cr) {
      const { hits, reads, ...rest } = cr;
      run.cache = { ...rest, hitRate: reads ? hits / reads : 0 };
    }
    if (n.type === "queue") {
      const messages = total(run.after?.arrived ?? before.arrived);
      const count = x.ops.reduce((a, b) => a + b, 0);
      const mix = ops.map((o, i) => ({ name: o.name, kind: o.kind, share: count ? x.ops[i] / count : 0 })).filter((o) => o.share > 0);
      run.queue = queueRun(n, messages, drainOf(resolved, n.id, mix, messages, busyNow, changeOf), seed);
    }
    return run;
  });

  // The model again, with each cache's measured hit rate in place of its assumed one.
  const failures = faultFailures(graph, testCase, fault);
  const tc: TestCase = fault ? { ...testCase, id: `${testCase.id}+real`, failures: [...testCase.failures, ...failures.failures], load: failures.burst ? { ...testCase.load, burst: failures.burst } : testCase.load } : testCase;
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
  opts.onProgress?.(1);

  const edgeRates = (p: number) => Object.fromEntries(graph.edges.map((e) => [e.id, rate(p, edgeCounts[p].get(e.id) ?? 0)]));
  return { seed, requests: N, rps, fault, nodes, edges: edgeRates(finalPhase), edgesBefore: edgeRates(0), model, measured: measuredResult, notes };
}

// The real log at this queue's arrival rate. One consumer a box, as Kafka has it, and each finishes its
// share of what the queue can drain. The log runs at most 1,000 messages a second: above that each of its
// messages stands for several, and the backlog is scaled back up.
function queueRun(n: GraphNode, rate: number, drain: Drain, seed: number): QueueRun {
  const boxes = Math.min(MAX_BOXES, drain.boxes);
  const each = Math.max(1, rate / QUEUE_LIMITS.rate);
  const processMs = drain.perSecond > 0 ? (boxes * 1000 * each) / drain.perSecond : Infinity;
  const r = runQueue({ partitions: boxes, consumers: boxes, rate: rate / each, processMs, assignor: "range", hot: false, dlq: false, backlog: 0, keys: 100_000 }, [], seed, QUEUE_SECONDS);
  const lag: number[] = [];
  for (const s of r.samples) lag[Math.floor(s.t)] = Math.round(s.waiting * each);
  const { partitions } = prm(n);
  return {
    ...(n.profile === "kafka" ? { partitions: partitions ?? profileOf(n).defaults.instances } : {}),
    boxes: drain.boxes,
    inHand: prm(n).consumers ?? profileOf(n).defaults.consumers,
    rate,
    drain: drain.perSecond,
    by: drain.by,
    scaled: each > 1,
    lag,
    growing: rate > drain.perSecond,
    finalLag: lag.at(-1) ?? 0,
  };
}

// Where a cache's misses go: the arrows out of it, and those the caller takes when it misses.
export function missesTo(graph: DesignGraph, cacheId: string): string[] {
  const into = new Set(graph.edges.filter((e) => e.to === cacheId).map((e) => e.id));
  return [...new Set(graph.edges.filter((e) => e.from === cacheId || (e.missOf !== undefined && into.has(e.missOf))).map((e) => e.to))];
}

// The same fault, as the simulator understands it.
function faultFailures(graph: DesignGraph, tc: TestCase, fault: DesignFault | undefined): { failures: TestCase["failures"]; burst?: TestCase["load"]["burst"] } {
  if (!fault) return { failures: [] };
  const d = tc.load.durationS;
  const atS = Math.round(d * FAULT_AT * 100) / 100;
  const durationS = Math.max(0.01, d - atS);
  if (fault.kind === "spike") return { failures: [], burst: { atS, durationS, multiplier: fault.multiplier ?? 10 } };
  const n = graph.nodes.find((x) => x.id === fault.nodeId);
  if (!n) return { failures: [] };
  if (fault.kind === "slow") return { failures: [{ nodeId: n.id, atS, durationS, kind: "slow", factor: fault.factor ?? 10 }] };
  return { failures: [{ nodeId: n.id, atS, durationS, kind: "down", ...(fault.instances ? { instances: fault.instances } : {}) }] };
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
const per = (r: number) => (r >= 100 ? Math.round(r).toLocaleString("en-GB") : r >= 10 ? r.toFixed(0) : r.toFixed(1));

// "Model assumed / replay measured", one plain line per node that has something to say.
export type Finding = { id: string; label: string; model: string; real: string; line: string; level: "ok" | "warn" | "bad" };

// "39,590 requests a second", "410 writes a second": the kinds that did not happen are left out.
const took = ({ reads, writes }: Rates) => (reads && writes ? `${per(reads)} reads and ${per(writes)} writes a second` : `${per(reads || writes)} ${reads ? "reads" : "writes"} a second`);
// Round robin makes the instances alike, so they are listed only where a fault set them apart.
function spread(each: number[] | undefined): string {
  if (!each || each.length < 2) return "";
  const up = each.filter((x) => x > 0);
  const even = Math.max(...up) - Math.min(...up) <= 0.05 * Math.max(...up);
  if (!even) return `, ${each.map(per).join(" / ")} per instance`;
  return up.length === each.length ? `, about ${per(up[0])} on each of ${each.length}` : `, about ${per(up[0])} on each of the ${up.length} still up`;
}

export function findings(run: DesignRun, graph: DesignGraph, labelOf: (id: string) => string = (id) => run.nodes.find((n) => n.id === id)?.label ?? id): Finding[] {
  const out: Finding[] = [];
  const now = (n: NodeRun) => n.after ?? n;
  const modelNode = (id: string) => run.model.nodes.find((m) => m.id === id);
  for (const raw of run.nodes) {
    const n = { ...raw, label: labelOf(raw.id) };
    if (n.type === "client") continue;
    const a = total(now(n).arrived);
    const add = (f: Pick<Finding, "model" | "real" | "line" | "level">) => out.push({ id: n.id, label: n.label, ...f });
    const m = modelNode(n.id);
    const busyLine = m ? `${per(m.throughputRps)}/s, ${pct(m.utilisation)} busy` : "not run";
    if (n.down) {
      add({ model: busyLine, real: "down", line: isCacheRun(n) ? `${n.label} was down, so every read went past it.` : `${n.label} was down: ${per(now(n).failed)} requests a second failed there.`, level: "bad" });
    } else if (!a) {
      continue;
    } else if (n.cache) {
      const c = n.cache;
      // Behind the cache, reads scale by the miss share: (1 - measured) / (1 - assumed).
      const x = (1 - c.hitRate) / Math.max(0.001, 1 - c.modelHitRate);
      const behind = missesTo(graph, n.id).map(labelOf);
      const tail = behind.length && Math.abs(x - 1) >= 0.05 ? ` Its misses send ${behind.join(" and ")} ${x.toFixed(1)}× the reads the model expects.` : "";
      add({
        model: `${pct(c.modelHitRate)} hits`,
        real: `${pct(c.hitRate)} hits`,
        line: c.basis === "rate" ? `${n.label} answered ${pct(c.hitRate)} of reads, on keys picked to match the model.` : Math.abs(c.hitRate - c.modelHitRate) < 0.05 ? `${n.label} answered ${pct(c.hitRate)} of reads, as the model assumes.` : `${n.label} answered ${pct(c.hitRate)} of reads, not the ${pct(c.modelHitRate)} the model assumes.${tail}`,
        level: c.hitRate + 0.05 < c.modelHitRate ? "warn" : "ok",
      });
    } else if (n.queue) {
      const q = n.queue;
      const why = q.by === "hand" ? `with ${q.inHand} in hand at once` : q.by === "broker" ? `as fast as ${q.partitions === 1 ? "its one partition" : q.partitions ? `its ${q.partitions} partitions` : "it"} can take them` : `as fast as ${labelOf(q.by.nodeId)} can work`;
      add({
        model: run.model.queueLagMs ? `lag p99 ${Math.round(run.model.queueLagMs.p99Ms)} ms` : "no lag figure",
        real: q.growing ? `${q.finalLag.toLocaleString("en-GB")} messages behind` : "keeps up",
        line: q.growing
          ? `${n.label} falls behind: ${per(q.rate)} messages arrive a second and ${per(q.drain)} are finished, ${why}. After ${QUEUE_SECONDS} s, ${q.finalLag.toLocaleString("en-GB")} are waiting, and it keeps growing.`
          : `${n.label} keeps up: ${per(q.rate)} messages arrive a second, and ${per(q.drain)} could be finished.`,
        level: q.growing ? "bad" : "ok",
      });
    } else if (n.limit && a < (n.capacity ?? Infinity)) {
      const no = now(n).refused ?? 0;
      const some = no / a >= 0.0005; // the simulator's own threshold for saying so
      add({
        model: `limit of ${per(n.limit.rps)}/s${n.limit.perClient ? " for each caller" : ""}`,
        real: `${per(no)}/s refused`,
        line: some ? `${n.label} refused ${per(no)} of ${per(a)} requests a second; the rest went on.` : `${n.label} let all ${per(a)} requests a second through.`,
        level: some ? "warn" : "ok",
      });
    } else if (n.capacity !== undefined && n.type !== "load_balancer") {
      const u = a / n.capacity;
      const full = u >= 1 ? `, more than the ${per(n.capacity)} it can serve` : `, ${pct(u)} of what it can serve`;
      add({ model: busyLine, real: `${per(a)}/s, ${pct(u)} busy`, line: `${n.label} took ${took(now(n).arrived)}${spread(n.perInstance)}${full}.`, level: u >= 1 ? "bad" : u >= 0.8 ? "warn" : "ok" });
    }
  }
  return out;
}
const isCacheRun = (n: NodeRun) => n.type === "cache";
