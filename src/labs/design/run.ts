// "Run for real" (GH-92): the learner's whole board, with each box backed by its engine. A seeded
// request trace walks the graph along its edges, so every node sees only what actually reaches it:
// caches run the real eviction engine (../cache.ts), queues the real partitioned log (../queue.ts),
// rate limiters turn away what is over their limit, and everything else counts what arrives. They give behaviour (hits,
// evictions, lag, redelivery); the model still gives latency, so the simulator runs again with the
// measured hit rates and both results come back. Grading never reads this.
import type { DesignGraph, GraphEdge, GraphNode, Probe, SimResult, TestCase } from "@/src/contracts";
import { getProfile, simulate } from "@/src/sim";
import { failureTargets } from "@/src/sim/failures";
import { exponential, stream } from "@/src/sim/rng";
import { make, zipfKeys, type Policy } from "../cache";
import { DEFAULT_SHARE, modelHitRate, roundRate, type CacheTraffic } from "../measured";
import { QUEUE_LIMITS, runQueue, type QueueEvent } from "../queue";

// 100,000 requests walk in well under a second in a Worker; the first half warms the caches up.
export const DESIGN_REQUESTS = 100_000;
// When the problem gives no traffic shape: a keyspace and skew that are common, and said to be assumed.
export const DEFAULT_TRAFFIC: CacheTraffic = { keyspace: 100_000, skew: 1 };
// The fault lands this far into the measured window, as in the Break it replay (src/scenario/breakScene.ts).
export const FAULT_AT = 0.15;
export const QUEUE_SECONDS = 30;
const MAX_DEPTH = 16;

export type DesignFault =
  | { kind: "kill"; nodeId: string; instances?: number } // instances absent: the whole node
  | { kind: "slow"; nodeId: string; factor?: number }
  | { kind: "spike"; multiplier?: number };

export type Traffic = CacheTraffic & { assumed: boolean };
export type Rates = { reads: number; writes: number }; // per second
export type CacheRun = { hitRate: number; modelHitRate: number; evictions: number; capacity: number; capacityAssumed: boolean; policy: Policy };
export type QueueRun = {
  partitions: number;
  consumers: number;
  rate: number; // messages a second into the engine (scaled down when above its limit)
  processMs: number;
  scaled: boolean;
  lag: number[]; // total lag at each second
  growing: boolean;
  finalLag: number;
  duplicates: number;
  throughput: number; // messages finished a second, as the engine ran it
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
  queue?: QueueRun;
  down: boolean; // the fault took the whole node down
};
export type DesignRun = {
  seed: number;
  requests: number;
  rps: number;
  traffic: Traffic;
  fault?: DesignFault;
  nodes: NodeRun[];
  edges: Record<string, number>; // calls a second along each edge, after the fault when one is set
  edgesBefore: Record<string, number>; // the same before the fault (equal to edges with none)
  model: SimResult; // the simulator as it stands
  measured: SimResult; // the simulator with the measured hit rates
  notes: string[];
};

type Params = Record<string, number | undefined>;
const prm = (n: GraphNode) => (n.params ?? {}) as Params;
const profileOf = (n: GraphNode) => getProfile(n.type, n.profile);
const BALANCED = new Set(["load_balancer", "app_server", "worker", "api_gateway"]);
const isCache = (n: GraphNode) => n.type === "cache";

function instancesOf(n: GraphNode): number {
  return Math.max(1, prm(n).instances ?? profileOf(n).defaults.instances);
}

// Requests a second the model's profile can serve at this read/write mix: units x workers / service time.
function capacityOf(n: GraphNode, readShare: number): number | undefined {
  if (n.type === "client" || n.type === "queue") return undefined;
  const p = profileOf(n);
  const q = prm(n);
  const workers = q.concurrency ?? p.defaults.concurrency;
  const units = n.type === "database" ? (q.replicas ?? 1) * (q.shards ?? 1) : n.type === "search_index" ? (q.shards ?? 1) : instancesOf(n);
  const ms = q.serviceMs ?? readShare * p.readMs.typical + (1 - readShare) * p.writeMs.typical;
  return ms > 0 ? (units * workers * 1000) / ms : undefined;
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
  const traffic: Traffic = opts.traffic ? { ...opts.traffic, assumed: false } : { ...DEFAULT_TRAFFIC, assumed: true };
  const N = opts.requests ?? DESIGN_REQUESTS;
  const warm = Math.floor(N / 2);
  const faultFrom = warm + Math.floor((N - warm) * FAULT_AT);
  const fault = opts.fault;
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const notes: string[] = [];
  if (traffic.assumed) notes.push(`Keys assumed: ${traffic.keyspace.toLocaleString("en-GB")} keys, Zipf skew ${traffic.skew}.`);

  const ops = testCase.load.operations;
  const readShare = ops.filter((o) => o.kind === "read").reduce((t, o) => t + o.share, 0);
  const keys = zipfKeys(traffic.keyspace, traffic.skew, N, seed, traffic.shiftEvery);
  const pickOp = stream(seed, "design:ops");
  const hitDraw = stream(seed, "design:cdn");

  // Real caches, one per cache node, at its size (a tenth of the keys when unset, as the cache lab does).
  const caches = new Map<string, { access(k: number): boolean; evictions: number }>();
  const cacheRuns = new Map<string, CacheRun & { hits: number; reads: number }>();
  for (const n of graph.nodes.filter(isCache)) {
    const set = prm(n).capacityKeys;
    const capacity = Math.min(traffic.keyspace, set ?? Math.max(1, Math.round(traffic.keyspace * DEFAULT_SHARE)));
    const policy = opts.policy?.[n.id] ?? "lru";
    caches.set(n.id, make(policy, capacity, traffic.keyspace));
    cacheRuns.set(n.id, { hitRate: 0, modelHitRate: modelHitRate(n), evictions: 0, capacity, capacityAssumed: set === undefined, policy, hits: 0, reads: 0 });
    if (set === undefined) notes.push(`${n.label ?? n.id}: no size set, so it holds ${capacity.toLocaleString("en-GB")} keys (a tenth of them).`);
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
  type Count = { reads: number; writes: number; passed: number; failed: number; refused: number; inst: number[] };
  const fresh = (n: GraphNode): Count => ({ reads: 0, writes: 0, passed: 0, failed: 0, refused: 0, inst: new Array(BALANCED.has(n.type) ? instancesOf(n) : 0).fill(0) });
  const counts = [new Map(graph.nodes.map((n) => [n.id, fresh(n)])), new Map(graph.nodes.map((n) => [n.id, fresh(n)]))];
  const edgeCounts = [new Map<string, number>(), new Map<string, number>()];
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
    const key = keys[i];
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
        if (op.kind === "read" && !down) {
          const hit = caches.get(id)!.access(key);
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
    const cap = capacityOf(n, readShare);
    if (cap !== undefined) run.capacity = cap / slowFactor(n.id);
    const cr = cacheRuns.get(n.id);
    if (cr) {
      const { hits, reads, ...rest } = cr;
      run.cache = { ...rest, hitRate: reads ? hits / reads : 0, evictions: caches.get(n.id)!.evictions };
    }
    if (n.type === "queue") run.queue = queueRun(graph, n, run.after?.arrived ?? before.arrived, fault, slowFactor, seed);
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
  return { seed, requests: N, rps, traffic, fault, nodes, edges: edgeRates(finalPhase), edgesBefore: edgeRates(0), model, measured: measuredResult, notes };
}

// The real log at this queue's arrival rate, with the consumers' work taken from what they call next.
function queueRun(graph: DesignGraph, n: GraphNode, arrived: Rates, fault: DesignFault | undefined, slow: (id: string) => number, seed: number): QueueRun {
  const p = prm(n);
  const consumers = Math.min(QUEUE_LIMITS.consumers, Math.max(1, p.consumers ?? profileOf(n).defaults.consumers));
  const partitions = Math.min(QUEUE_LIMITS.partitions, Math.max(1, p.partitions ?? consumers));
  // One message's work is the service time of each node the consumer calls next.
  let work = 0;
  for (const e of graph.edges.filter((e) => e.from === n.id)) {
    const to = graph.nodes.find((m) => m.id === e.to);
    if (!to) continue;
    const q = prm(to);
    work += (q.serviceMs ?? profileOf(to).writeMs.typical) * slow(to.id) * (e.fanout ?? 1);
  }
  let rate = arrived.reads + arrived.writes;
  let processMs = Math.max(1, work || 10);
  // The engine runs at most 1,000 messages a second; above that, slow each message by the same
  // factor so the load per consumer (rate x work) stays what it was.
  let scaled = false;
  if (rate > QUEUE_LIMITS.rate) {
    processMs *= rate / QUEUE_LIMITS.rate;
    rate = QUEUE_LIMITS.rate;
    scaled = true;
  }
  if (processMs > QUEUE_LIMITS.processMs) {
    rate = Math.max(1, (rate * QUEUE_LIMITS.processMs) / processMs);
    processMs = QUEUE_LIMITS.processMs;
    scaled = true;
  }
  const settings = { partitions, consumers, rate: Math.round(rate), processMs: Math.round(processMs), assignor: "range" as const, hot: false, dlq: false, backlog: 0 };
  const events: QueueEvent[] = fault?.kind === "kill" && fault.nodeId === n.id ? [{ at: QUEUE_SECONDS * FAULT_AT, kind: "kill" }] : [];
  const r = runQueue(settings, events, seed, QUEUE_SECONDS);
  const lag: number[] = [];
  for (const s of r.samples) {
    const sec = Math.floor(s.t);
    lag[sec] = s.lag.reduce((a, b) => a + b, 0);
  }
  const flat = lag.filter((v) => v !== undefined);
  const third = Math.max(1, Math.floor(flat.length / 3));
  const early = Math.max(...flat.slice(0, third));
  const late = flat.slice(-third);
  const growing = late[late.length - 1] > early * 1.5 + settings.rate && late[late.length - 1] >= late[0];
  return { partitions, consumers, rate: settings.rate, processMs: settings.processMs, scaled, lag: flat, growing, finalLag: r.totalLag, duplicates: r.duplicates, throughput: r.processed / QUEUE_SECONDS };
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
const total = (r: Rates) => r.reads + r.writes;

// "Model assumed / replay measured", one plain line per node that has something to say.
export type Finding = { id: string; label: string; model: string; real: string; line: string; level: "ok" | "warn" | "bad" };

export function findings(run: DesignRun, labelOf: (id: string) => string = (id) => run.nodes.find((n) => n.id === id)?.label ?? id): Finding[] {
  const out: Finding[] = [];
  const now = (n: NodeRun) => n.after ?? n;
  const modelNode = (id: string) => run.model.nodes.find((m) => m.id === id);
  for (const raw of run.nodes) {
    const n = { ...raw, label: labelOf(raw.id) };
    if (n.cache) {
      const c = n.cache;
      // Behind the cache, reads scale by the miss share: (1 - measured) / (1 - assumed).
      const x = (1 - c.hitRate) / Math.max(0.001, 1 - c.modelHitRate);
      const behind = run.nodes.find((m) => m.type === "database" && m.arrived.reads > 0);
      const tail = behind && Math.abs(x - 1) >= 0.05 ? `, so ${labelOf(behind.id)} gets ${x.toFixed(1)}× the reads the model expects` : "";
      out.push({
        id: n.id,
        label: n.label,
        model: `${pct(c.modelHitRate)} hits`,
        real: `${pct(c.hitRate)} hits, ${c.evictions.toLocaleString("en-GB")} evictions`,
        line: `Your cache answered ${pct(c.hitRate)} of reads, not the ${pct(c.modelHitRate)} the model assumes${tail}.`,
        level: c.hitRate + 0.05 < c.modelHitRate ? "warn" : "ok",
      });
    } else if (n.queue) {
      const q = n.queue;
      out.push({
        id: n.id,
        label: n.label,
        model: run.model.queueLagMs ? `lag p99 ${Math.round(run.model.queueLagMs.p99Ms)} ms` : "no lag figure",
        real: `${q.finalLag.toLocaleString("en-GB")} messages behind${q.duplicates ? `, ${q.duplicates} read twice` : ""}`,
        line: q.growing
          ? `${q.consumers} consumer${q.consumers === 1 ? "" : "s"} can't keep up: the backlog grew to ${q.finalLag.toLocaleString("en-GB")} messages in ${QUEUE_SECONDS} s and keeps growing.`
          : `${q.consumers} consumer${q.consumers === 1 ? "" : "s"} kept up: the backlog stayed at about ${Math.round(q.lag[q.lag.length - 1] ?? 0)} messages.`,
        level: q.growing ? "bad" : "ok",
      });
    } else if (n.limit && !n.down && total(now(n).arrived) < (n.capacity ?? Infinity)) {
      const a = total(now(n).arrived);
      const no = now(n).refused ?? 0;
      if (!a) continue;
      const some = no / a >= 0.0005; // the simulator's own threshold for saying so
      out.push({
        id: n.id,
        label: n.label,
        model: `limit of ${per(n.limit.rps)}/s${n.limit.perClient ? " for each caller" : ""}`,
        real: `${per(no)}/s refused`,
        line: some ? `${n.label} refused ${per(no)} of ${per(a)} requests a second; the rest went on.` : `${n.label} let all ${per(a)} requests a second through.`,
        level: some ? "warn" : "ok",
      });
    } else if (n.capacity !== undefined && n.type !== "load_balancer") {
      const a = total(now(n).arrived);
      if (!a && !n.down) continue;
      const m = modelNode(n.id);
      const u = a / n.capacity;
      const line = n.down
        ? `${n.label} was down: ${per(now(n).failed)} requests a second failed there.`
        : n.perInstance && n.perInstance.length > 1
          ? `${n.label} took ${per(a)} requests a second, ${n.perInstance.map(per).join(" / ")} per instance${u >= 1 ? `, more than the ${per(n.capacity)} it can serve` : ""}.`
          : `${n.label} took ${per(now(n).arrived.reads)} reads and ${per(now(n).arrived.writes)} writes a second${u >= 1 ? `, more than the ${per(n.capacity)} it can serve` : `, ${pct(u)} of what it can serve`}.`;
      out.push({ id: n.id, label: n.label, model: m ? `${per(m.throughputRps)}/s, ${pct(m.utilisation)} busy` : "not run", real: n.down ? "down" : `${per(a)}/s arrived`, line, level: n.down || u >= 1 ? "bad" : u >= 0.8 ? "warn" : "ok" });
    }
  }
  return out;
}
