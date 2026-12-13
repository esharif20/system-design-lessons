// Seeded discrete-event simulation. Open-loop Poisson arrivals (independent of responses, so no
// coordinated omission), each unit a FIFO queue with c workers, edge semantics as in
// src/contracts/graph.ts: order groups in sequence, parallel calls within a group, fanout, async
// fire-and-forget (lost or late where no queue holds the work), cache misses, missOf for cache-aside,
// queues replying after enqueue with consumers draining later (queue lag) and retrying what fails on a
// box that is down, maxQueue rejections, rate limiters (a token bucket: requests without a token fail
// once they have been checked), CDN misses paying the origin trip, bursts and failures.
import { failUnrouted, unservedOps } from "../noroute";
import { DesignGraph, SIM_LIMITS, TestCase, graphHash, type NodeMetrics, type OpMetrics, type Series, type SimResult } from "@/src/contracts";
import { emptyOp, evaluateInvariants, histogramFromSorted, lagOps, limiterWarnings, markBottlenecks, quantileSorted, round, saturationWarnings } from "../metrics";
import { failureTargets } from "../failures";
import { bill } from "../bill";
import { buildModel, counterChecks, computeFlows, groupsFor, isCacheLike, isHandoff, MAX_DEPTH, opLoads, typical, type Boxes, type Pick, type ResolvedEdge, type ResolvedNode } from "../model";
import { exponential, serviceDraw, stream, type Rng } from "../rng";
import { EventHeap, type Action } from "./heap";
import { fullLengthLag, type LagSample } from "./lag";
import { buildTimeline, nextScheduled, pickScheduled, windowFor } from "./schedule";
import { newSpan, newTracer, type RequestTrace, type Span } from "./trace";

export type { Hop, RequestTrace } from "./trace";

// `down`: the call failed because a node on it was down (a failure window), not because it was
// turned away or broke downstream. A cache-aside read treats that as a miss (see runSeq).
// `ms`: the call's service time without station waits (service, network, miss penalties, the
// slowest of parallel calls): a queue consumer's busy time, so a saturated station behind it shows
// as its own utilisation, not the queue's (as in the analytical layer).
type Done = (ok: boolean, missed: boolean, down: boolean, ms: number) => void;
type Job = { svc: number; done: Action };
type Unit = { busy: number; q: (Job | undefined)[]; qh: number };
// `began`: when its first try started; until then it stood in the queue's own line.
type Msg = { t0: number; op: Op; depth: number; tries: number; began?: number };
// `span`: set only on a request being traced (opts.trace); each call then gets its own copy of the op.
type Op = { name: string; kind: "read" | "write"; share: number; index: number; clients?: number; caller?: number; span?: Span; req?: Req; attempt?: Attempt };
// One try at a queued message: whether a box it called, at any depth, was down.
type Attempt = { down: boolean };
// One request whose async work can be lost after (or before) its caller is answered. Kept only on
// designs that send async work.
type Req = { t0: number; index: number; measured: boolean; answered: boolean; lost: boolean };
type NodeState = {
  n: ResolvedNode;
  units: Unit[];
  svcRng: Rng;
  routeRng: Rng;
  hitRng: Rng;
  work: number[]; // service ms offered to each unit class in the window
  calls: number;
  backlog: (Msg | undefined)[];
  bh: number;
  free: number;
  consumerWork: number; // service ms (no downstream station waits) of messages enqueued in the window
  // `lost`: unit indexes out of service (a failure of some instances); the node keeps serving.
  windows: { from: number; to: number; down: boolean; factor: number; lost?: Set<number> }[];
  // Rate limiters: a bucket for each caller of an operation that says how many it has, and one shared by
  // the rest, under "". Made when first needed.
  buckets: Map<string, { tokens: number; refilledAt: number }>;
  offered: number; // rate limiters: arrivals in the window, and those turned away
  rejected: number;
  writes: number; // search indexes: writes in the window (for the index-lag note)
};

// How long a message waits before its next try: doubling from 100 ms to at most 5 s, as a visibility
// timeout or a consumer's backoff does. On the test case's clock, so it shrinks with a shortened run; the
// lag it adds is put back on that clock when it is reported (lag.ts).
const RETRY = { firstMs: 100, maxMs: 5000 };

// A limiter's bucket holds a tenth of a second of its rate (at least 5 tokens): short clumps of
// Poisson arrivals pass, a sustained rate above the limit is turned away.
const bucketOf = (n: ResolvedNode) => Math.max(5, n.limitRps * 0.1);

// `trace`: keep the paths of a few requests (GH-114). It draws no random numbers, so the rest of the
// result is the same with it on or off.
export type SimulateOptions = { seed?: number; maxRequests?: number; series?: boolean; trace?: boolean };
export type TracedResult = SimResult & { trace?: RequestTrace[] };

// The engine without the served-by rule: queueing tests on fixtures that end at an app server use it.
export function simulateRaw(graphIn: DesignGraph, testCaseIn: TestCase, opts: SimulateOptions = {}, pick: Pick = typical, unserved: readonly string[] = []): TracedResult {
  const graph = DesignGraph.parse(graphIn);
  const tc = TestCase.parse(testCaseIn);
  const seed = opts.seed ?? tc.seed;
  const maxRequests = opts.maxRequests ?? SIM_LIMITS.browser.maxRequests;
  const model = buildModel(graph, pick);
  const warnings = [...model.warnings];
  const load = tc.load;

  // Request budget: shorten the window (and everything timed within it) to fit.
  const burstExtra = load.burst ? load.rps * (load.burst.multiplier - 1) * Math.max(0, Math.min(load.burst.durationS, load.durationS - load.burst.atS)) : 0;
  const scheduled = (tc.schedule?.length ?? 0) > 0;
  const expected = scheduled ? buildTimeline(tc, 1).expected : load.rps * load.durationS + burstExtra;
  const f = expected > maxRequests ? maxRequests / expected : 1;
  const durationMs = load.durationS * f * 1000;
  const warmMs = load.warmupS * f * 1000;
  let scaledDurationS: number | undefined;
  if (f < 1) {
    scaledDurationS = round(load.durationS * f, 3);
    warnings.push(`scaled: simulated ${scaledDurationS} s of ${load.durationS} s to stay within ${maxRequests} requests`);
  }
  const timeline = scheduled ? buildTimeline(tc, f) : undefined;
  if (timeline) warnings.push(...timeline.warnings);
  const burst = load.burst ? { from: load.burst.atS * f * 1000, to: (load.burst.atS + load.burst.durationS) * f * 1000, m: load.burst.multiplier } : undefined;

  // The timeline (GH-96): per-window tallies, only when asked for, so steady runs are untouched.
  const ser = (opts.series ?? scheduled) ? newTally(load.durationS, f, durationMs, load.operations.length, model.nodes.size, Math.max(1, ...[...model.nodes.values()].map((n) => n.classes.length))) : undefined;
  const nodeIndex = new Map([...model.nodes.keys()].map((id, i) => [id, i]));

  const heap = new EventHeap();
  let now = 0;
  let cycle = false;
  const inWindow = (t: number) => t >= warmMs && t <= durationMs;

  const state = new Map<string, NodeState>();
  for (const n of model.nodes.values()) {
    state.set(n.id, {
      n,
      units: Array.from({ length: n.units }, () => ({ busy: 0, q: [], qh: 0 })),
      svcRng: stream(seed, `svc:${n.id}`),
      routeRng: stream(seed, `route:${n.id}`),
      hitRng: stream(seed, `hit:${n.id}`),
      work: n.classes.map(() => 0),
      calls: 0,
      backlog: [],
      bh: 0,
      free: n.consumers,
      consumerWork: 0,
      windows: [],
      buckets: new Map(),
      offered: 0,
      rejected: 0,
      writes: 0,
    });
  }
  for (const fl of tc.failures) {
    const ids = failureTargets(graph, fl);
    if (ids.length === 0) {
      warnings.push(`ignored failure: ${fl.fromQueue ? `no queue hands ${fl.op} to a box` : fl.op === undefined ? `unknown node ${fl.nodeId}` : `no ${fl.nodeType ?? "node"} takes ${fl.op}`}`);
      continue;
    }
    for (const id of ids) {
      const st = state.get(id)!;
      const w = { from: fl.atS * f * 1000, to: (fl.atS + fl.durationS) * f * 1000, down: fl.kind === "down", factor: fl.kind === "slow" ? (fl.factor ?? 2) : 1 };
      // Some instances down: the last k units go (database followers before leaders), the rest serve.
      const k = fl.kind === "down" ? fl.instances : undefined;
      if (fl.kind === "slow" && fl.instances !== undefined) warnings.push(`ignored instances on a slow failure of ${id}: every instance slows`);
      if (k !== undefined && k < st.n.units) st.windows.push({ ...w, down: false, lost: new Set(Array.from({ length: k }, (_, i) => st.n.units - 1 - i)) });
      else st.windows.push(w);
    }
  }

  const start = (u: Unit, svc: number, done: Action) => {
    u.busy++;
    heap.push(now + svc, () => {
      u.busy--;
      if (u.qh < u.q.length) {
        const j = u.q[u.qh]!;
        u.q[u.qh++] = undefined;
        if (u.qh > 1024 && u.qh * 2 > u.q.length) {
          u.q = u.q.slice(u.qh);
          u.qh = 0;
        }
        start(u, j.svc, j.done);
      }
      done();
    });
  };

  const callNode = (id: string, op: Op, depth: number, cb: Done, boxes?: Boxes) => {
    const s = state.get(id)!;
    const n = s.n;
    const arrived = now;
    if (depth > MAX_DEPTH) {
      cycle = true;
      cb(false, false, false, 0);
      return;
    }
    let factor = 1;
    let lost: Set<number> | undefined;
    for (const w of s.windows) {
      if (now >= w.from && now < w.to) {
        if (w.down) {
          if (op.attempt) op.attempt.down = true;
          cb(false, false, true, 0);
          return;
        }
        factor *= w.factor;
        if (w.lost) lost = lost ? new Set([...lost, ...w.lost]) : w.lost;
      }
    }
    let refused = false;
    if (Number.isFinite(n.limitRps)) {
      const key = op.clients === undefined ? "" : `${op.index}:${op.caller ?? 0}`;
      let b = s.buckets.get(key);
      if (!b) s.buckets.set(key, (b = { tokens: bucketOf(n), refilledAt: 0 }));
      b.tokens = Math.min(bucketOf(n), b.tokens + ((now - b.refilledAt) * n.limitRps) / 1000);
      b.refilledAt = now;
      if (inWindow(now)) s.offered++;
      // HTTP 429. Saying no takes the same check as saying yes, so it waits its turn and is served below.
      refused = b.tokens < 1;
      if (!refused) b.tokens -= 1;
      else if (inWindow(now)) s.rejected++;
    }
    if (n.type === "search_index" && op.kind === "write" && inWindow(now)) s.writes++;
    if (n.units === 0) {
      afterService(s, op, depth, cb, 0);
      return;
    }
    // Route: pick a unit class by share, then a unit uniformly (random split keeps each unit Poisson).
    let ci = 0;
    let ui = 0;
    if (boxes) {
      // From a queue with fewer partitions than this pool has boxes. If one of the boxes reading it is
      // down, its partitions go to one that was idle.
      const up = s.units.map((_, i) => (boxes.first + i) % n.units).filter((i) => !lost?.has(i)).slice(0, boxes.count);
      if (!up.length) {
        if (op.attempt) op.attempt.down = true;
        cb(false, false, true, 0);
        return;
      }
      ui = up[Math.floor(s.routeRng() * up.length)];
      ci = n.classes.findIndex((c) => ui < c.first + c.count);
    } else if (n.classes.length > 1) {
      const r = s.routeRng();
      let acc = 0;
      for (ci = 0; ci < n.classes.length - 1; ci++) {
        acc += op.kind === "read" ? n.classes[ci].readShare : n.classes[ci].writeShare;
        if (r < acc) break;
      }
    }
    const cl = n.classes[ci];
    if (!boxes) ui = cl.first + (cl.count > 1 ? Math.floor(s.routeRng() * cl.count) : 0);
    if (!boxes && lost?.has(ui)) {
      // A shard holds its own data, so its requests fail while it is down. Interchangeable units (app
      // instances, replicas) pass the request to a survivor in the class; with none left there, to a
      // survivor of another class that serves this kind of request (a follower's reads go to the
      // leader). None at all fails it.
      const shard = (n.type === "database" && ci === 0) || n.type === "search_index" || n.type === "queue";
      const aliveIn = (c: number) => Array.from({ length: n.classes[c].count }, (_, i) => n.classes[c].first + i).filter((i) => !lost!.has(i));
      let alive = shard ? [] : aliveIn(ci);
      if (!shard && !alive.length) {
        const other = n.classes.findIndex((c, j) => j !== ci && (op.kind === "read" ? c.readShare : c.writeShare) > 0 && aliveIn(j).length > 0);
        if (other >= 0) {
          ci = other;
          alive = aliveIn(other);
        }
      }
      if (!alive.length) {
        if (op.attempt) op.attempt.down = true;
        cb(false, false, true, 0);
        return;
      }
      ui = alive[Math.floor(s.routeRng() * alive.length)];
    }
    const u = s.units[ui];
    const svc = serviceDraw(s.svcRng, op.kind === "read" ? n.readMs : n.writeMs, n.cv) * factor;
    if (inWindow(now)) {
      s.work[ci] += svc;
      s.calls++;
    }
    if (ser) ser.work(nodeIndex.get(id)!, ci, now, svc / (cl.count * n.servers));
    const after = () => {
      if (op.span) {
        op.span.waitMs = Math.max(0, now - arrived - svc);
        op.span.workMs = svc;
      }
      if (refused) cb(false, false, false, svc);
      else afterService(s, op, depth, cb, svc);
    };
    if (u.busy < n.servers) start(u, svc, after);
    else if (n.maxQueue !== undefined && u.q.length - u.qh >= n.maxQueue) cb(false, false, false, 0);
    else u.q.push({ svc, done: after });
  };

  // `svc`: this node's own service time; the downstream calls' wait-free time is added to it.
  const afterService = (s: NodeState, op: Op, depth: number, cb: Done, svc: number) => {
    const n = s.n;
    if (isCacheLike(n.type)) {
      const hit = op.kind === "read" && s.hitRng() < n.hitRate;
      if (op.span) {
        if (op.kind === "read") op.span.cache = hit ? "hit" : "miss";
        if (!hit) op.span.travelMs += n.missPenaltyMs;
      }
      if (hit) cb(true, false, false, svc);
      else if (n.missPenaltyMs > 0) heap.push(now + n.missPenaltyMs, () => runSeq(n.id, op, depth, (ok, ms) => cb(ok, true, false, svc + n.missPenaltyMs + ms)));
      else runSeq(n.id, op, depth, (ok, ms) => cb(ok, true, false, svc + ms));
    } else if (n.type === "queue") {
      cb(true, false, false, svc); // replies on enqueue
      // Consumers work outside the request, so its trace ends at the enqueue.
      s.backlog.push({ t0: now, op: op.span || op.attempt ? { ...op, span: undefined, attempt: undefined } : op, depth, tries: 0 });
      consume(s);
    } else {
      runSeq(n.id, op, depth, (ok, ms) => cb(ok, false, false, svc + ms));
    }
  };

  const lagSamples: LagSample[] = [];
  const consume = (s: NodeState) => {
    while (s.free > 0 && s.bh < s.backlog.length) {
      const m = s.backlog[s.bh]!;
      s.backlog[s.bh++] = undefined;
      if (s.bh > 1024 && s.bh * 2 > s.backlog.length) {
        s.backlog = s.backlog.slice(s.bh);
        s.bh = 0;
      }
      s.free--;
      const tried = now;
      const began = m.began ?? now;
      // The consumer stays blocked for the whole downstream call (waits included), so lag grows
      // behind a saturated station; its busy time is the wait-free service (`ms`).
      let inLoop = true; // a call that fails at once answers before this loop moves on, which then takes the next
      const attempt: Attempt | undefined = tc.failures.length ? { down: false } : undefined;
      runSeq(s.n.id, attempt ? { ...m.op, attempt } : m.op, m.depth, (ok, ms) => {
        if (!ok && attempt?.down) {
          // Not handled, so the queue still has it. The consumer moves on and the message comes back
          // later; its lag runs from when it first arrived.
          const wait = Math.min(RETRY.maxMs, RETRY.firstMs * 2 ** m.tries) * f;
          heap.push(now + wait, () => {
            s.backlog.push({ ...m, tries: m.tries + 1, began });
            consume(s);
          });
          s.free++;
          if (!inLoop) consume(s);
          return;
        }
        if (inWindow(m.t0)) s.consumerWork += ms;
        lagSamples.push({ op: m.op.name, t0: m.t0, ms: now - m.t0, retryMs: tried - began, waits: [{ line: s.n.id, ms: began - m.t0 }, { line: `${s.n.id}/${m.op.name}`, ms: Math.max(0, now - tried - ms) }] });
        ser?.drain(nodeIndex.get(s.n.id)!, m.t0, ms / s.n.consumers);
        s.free++;
        consume(s);
      });
      inLoop = false;
    }
  };

  const callEdge = (e: ResolvedEdge, op: Op, depth: number, cb: Done) => {
    const half = e.rttMs / 2;
    let pending = e.fanout;
    let allOk = true;
    let anyMiss = false;
    let anyDown = false;
    let slowest = 0; // the caller waits for the slowest of the fanout copies
    const one: Done = (ok, missed, down, ms) => {
      allOk &&= ok;
      anyMiss ||= missed;
      anyDown ||= !ok && down;
      slowest = Math.max(slowest, ms);
      if (--pending === 0) cb(allOk, anyMiss, anyDown, e.rttMs + slowest);
    };
    for (let i = 0; i < e.fanout; i++) {
      let callOp = op;
      let reply = one;
      if (op.span) {
        const span = newSpan(e);
        op.span.children.push(span);
        callOp = { ...op, span };
        reply = (ok, missed, down, ms) => {
          span.doneMs = now;
          one(ok, missed, down, ms);
        };
      }
      if (half > 0) heap.push(now + half, () => callNode(e.to, callOp, depth + 1, (ok, missed, down, ms) => heap.push(now + half, () => reply(ok, missed, down, ms)), e.boxes));
      else callNode(e.to, callOp, depth + 1, reply, e.boxes);
    }
  };

  // An async send can be lost: into a queue that is down, or anywhere on its path where no queue holds
  // the work. The caller has its answer either way, so a loss turns the request into an error without
  // touching its latency, once however much of it is lost. Only work no queue holds adds lag here; a
  // queue's own lag runs from when the message lands.
  const sendsAsync = [...model.out.values()].some((list) => list.some((e) => e.async));
  const settle = (r: Req) => {
    if (!r.answered || !r.lost) return;
    ser?.lose(r.t0, r.index);
    if (r.measured) lostWork[r.index]++;
  };
  const send = (e: ResolvedEdge, op: Op, depth: number) => {
    const sent = now;
    callEdge(e, op, depth, (ok, _missed, _down, ms) => {
      if (!ok) {
        if (!op.req || op.req.lost) return;
        op.req.lost = true;
        settle(op.req);
        return;
      }
      if (!isHandoff(model, e)) return;
      lagSamples.push({ op: op.name, t0: sent, ms: now - sent, retryMs: 0, waits: [{ line: `${e.id}/${op.name}`, ms: Math.max(0, now - sent - ms) }] });
    });
  };
  // `cb`'s `ms`: the groups' wait-free time, each group its slowest synchronous call (see Done).
  const checks = new Map<string, Set<string>>();
  const checksFor = (op: string): Set<string> => {
    let c = checks.get(op);
    if (!c) checks.set(op, (c = counterChecks([...model.out.values()].flat().filter((e) => !e.ops || e.ops.includes(op)), (id) => model.nodes.get(id)?.type)));
    return c;
  };
  const runSeq = (nodeId: string, op: Op, depth: number, cb: (ok: boolean, ms: number) => void) => {
    const groups = groupsFor(model, nodeId, op.name);
    if (groups.length === 0) {
      cb(true, 0);
      return;
    }
    let total = 0;
    let hits: Map<string, boolean> | undefined;
    // Edges a later cache-aside edge depends on: if the cache on one is down, the read goes to the
    // miss edge's target instead of failing, as cache-aside code falls back to the store (GH-66).
    // A limiter whose counters are down is excused the same way: it goes on with its own count.
    const lookups = new Set([...groups.flat().map((e) => e.missOf).filter((x): x is string => !!x), ...checksFor(op.name)]);
    let gi = 0;
    const next = () => {
      if (gi >= groups.length) {
        cb(true, total);
        return;
      }
      const group = groups[gi++];
      let pending = 1; // held until every call in the group is launched
      let allOk = true;
      let slowest = 0;
      const finish = () => {
        if (--pending === 0) {
          total += slowest;
          if (allOk) next();
          else cb(false, total);
        }
      };
      for (const e of group) {
        if (e.missOf && hits?.get(e.missOf) === true) continue; // cache-aside: the cache hit
        if (e.async) {
          const unseen = op.span || op.attempt ? { ...op, span: undefined, attempt: undefined } : op;
          send(e, unseen, depth);
          continue;
        }
        pending++;
        callEdge(e, op, depth, (ok, missed, down, ms) => {
          slowest = Math.max(slowest, ms);
          const fallThrough = !ok && down && lookups.has(e.id);
          allOk &&= ok || fallThrough;
          (hits ??= new Map()).set(e.id, !missed && !fallThrough);
          finish();
        });
      }
      finish();
    };
    next();
  };

  // Arrivals.
  const ops: Op[] = load.operations.map((o, index) => ({ ...o, index }));
  const latencies = ops.map(() => [] as number[]);
  const errors = ops.map(() => 0);
  const lostWork = ops.map(() => 0); // requests answered whose async work was then lost
  const tracer = opts.trace ? newTracer(ops.map((o) => Math.min(expected, maxRequests) * o.share)) : undefined;
  const arrivalRng = stream(seed, "arrivals");
  const mixRng = stream(seed, "mix");
  const callerRng = stream(seed, "callers"); // drawn from only where an operation has several
  const baseRate = load.rps / 1000; // per ms
  let arrivals = 0;
  let lastArrival = 0;
  let nextArrival = (t: number): number => {
    for (;;) {
      const inBurst = burst && t >= burst.from && t < burst.to;
      const rate = baseRate * (inBurst ? burst!.m : 1);
      const boundary = burst ? (t < burst.from ? burst.from : t < burst.to ? burst.to : Infinity) : Infinity;
      const dt = exponential(arrivalRng, 1 / rate);
      if (t + dt < boundary) return t + dt;
      t = boundary; // memoryless: restart the draw at the rate change
    }
  };
  const thinRng = stream(seed, "thin");
  const piece = { i: 0 };
  if (timeline) nextArrival = (t) => nextScheduled(timeline.pieces, t, arrivalRng, thinRng, piece);
  const arrive = () => {
    arrivals++;
    lastArrival = now;
    let r = mixRng();
    let op = ops[ops.length - 1];
    if (timeline) op = ops[pickScheduled(timeline.pieces[Math.min(piece.i, timeline.pieces.length - 1)], now, r)];
    else
      for (const o of ops) {
        if (r < o.share) {
          op = o;
          break;
        }
        r -= o.share;
      }
    if (op.clients !== undefined && op.clients > 1) op = { ...op, caller: Math.floor(callerRng() * op.clients) };
    const client = model.clients.length > 1 ? model.clients[Math.floor(mixRng() * model.clients.length)] : model.clients[0];
    const t0 = now;
    const measured = inWindow(t0);
    ser?.arrive(t0);
    const span = measured ? tracer?.sample(op.index) : undefined;
    const req: Req | undefined = sendsAsync ? { t0, index: op.index, measured, answered: false, lost: false } : undefined;
    runSeq(client, span || req ? { ...op, ...(span && { span }), ...(req && { req }) } : op, 0, (ok) => {
      ser?.done(t0, op.index, ok, now - t0);
      if (req && ok) {
        req.answered = true;
        settle(req);
      }
      if (span && ok) tracer!.keep(op.index, now - t0, span);
      if (!measured) return;
      if (ok) latencies[op.index].push(now - t0);
      else errors[op.index]++;
    });
    const t = nextArrival(now);
    if (t <= durationMs && arrivals < maxRequests) heap.push(t, arrive);
  };
  if (model.clients.length > 0) {
    const t = nextArrival(0);
    if (t <= durationMs) heap.push(t, arrive);
  }

  while (heap.size > 0) {
    now = heap.pop();
    heap.nextAction!();
  }

  if (cycle) warnings.push(`cycle: call chains deeper than ${MAX_DEPTH} failed`);
  // If the budget cap stopped arrivals early, measure up to the last arrival.
  const endMs = arrivals >= maxRequests ? Math.min(durationMs, lastArrival) : durationMs;
  const windowMs = Math.max(1e-9, endMs - warmMs);
  const windowS = windowMs / 1000;

  const opsOut: Record<string, OpMetrics> = {};
  const fastMs: number[] = []; // per operation, for the trace's fast request
  for (const op of ops) {
    const xs = Float64Array.from(latencies[op.index]).sort();
    const count = xs.length + errors[op.index];
    if (count === 0) {
      opsOut[op.name] = emptyOp();
      continue;
    }
    let sum = 0;
    for (let i = 0; i < xs.length; i++) sum += xs[i];
    const p99 = quantileSorted(xs, 0.99);
    fastMs[op.index] = quantileSorted(xs, 0.05);
    opsOut[op.name] = {
      count,
      meanMs: round(xs.length ? sum / xs.length : 0),
      p50Ms: round(quantileSorted(xs, 0.5)),
      p95Ms: round(quantileSorted(xs, 0.95)),
      p99Ms: round(p99),
      throughputRps: round((xs.length - lostWork[op.index]) / windowS),
      errorRate: round((errors[op.index] + lostWork[op.index]) / count, 6),
      histogram: histogramFromSorted(xs, p99),
    };
  }

  const nClients = Math.max(1, model.clients.length);
  const nodes = markBottlenecks(
    graph.nodes.map((gn): NodeMetrics => {
      const s = state.get(gn.id)!;
      const n = s.n;
      let util = 0;
      n.classes.forEach((cl, i) => (util = Math.max(util, s.work[i] / (cl.count * n.servers * windowMs))));
      if (n.type === "queue" && n.consumers > 0) util = Math.max(util, s.consumerWork / (n.consumers * windowMs));
      const throughput = n.type === "client" ? arrivalsInWindow(latencies, errors) / windowS / nClients : s.calls / windowS;
      return { id: gn.id, utilisation: round(util, 6), throughputRps: round(throughput), bottleneck: false };
    }),
  );
  warnings.push(...limiterWarnings([...state.values()].map((s) => ({ n: s.n, offered: s.offered / windowS, rejected: s.rejected / windowS, writes: s.writes / windowS })), load.operations.some((o) => o.clients !== undefined)));
  warnings.push(...saturationWarnings(nodes));

  let queueLagMs: SimResult["queueLagMs"];
  const opLagMs: NonNullable<SimResult["opLagMs"]> = {};
  const putsOff = sendsAsync || graph.nodes.some((n) => n.type === "queue");
  if (putsOff) {
    const lags = fullLengthLag(lagSamples, f, durationMs);
    lagSamples.forEach((x, i) => ser?.late(x.t0, lags[i]));
    const xs = Float64Array.from(lags.filter((_, i) => inWindow(lagSamples[i].t0))).sort();
    queueLagMs = { p50Ms: round(quantileSorted(xs, 0.5)), p99Ms: round(quantileSorted(xs, 0.99)) };
    for (const op of lagOps(tc)) {
      const own = Float64Array.from(lags.filter((_, i) => lagSamples[i].op === op && inWindow(lagSamples[i].t0))).sort();
      if (own.length) opLagMs[op] = { p50Ms: round(quantileSorted(own, 0.5)), p99Ms: round(quantileSorted(own, 0.99)) };
    }
  }

  const monthlyCostUsd = round(bill(model, computeFlows(model, opLoads(tc)), tc).totalUsd, 2);
  return {
    version: 1,
    method: "des",
    graphHash: graphHash(graph),
    testCaseId: tc.id,
    seed,
    ops: opsOut,
    nodes,
    monthlyCostUsd,
    ...(queueLagMs ? { queueLagMs } : {}),
    ...(Object.keys(opLagMs).length ? { opLagMs } : {}),
    invariants: evaluateInvariants(tc, opsOut, monthlyCostUsd, queueLagMs, opLagMs),
    ...(scaledDurationS !== undefined ? { scaledDurationS } : {}),
    ...(ser ? { series: ser.out(ops.map((o) => o.name), graph.nodes.map((n) => [n.id, nodeIndex.get(n.id)!] as const), putsOff) } : {}),
    warnings,
    ...(tracer ? { trace: tracer.pick(unserved, ops.map((o) => ({ name: o.name, fastMs: fastMs[o.index], medianMs: opsOut[o.name].p50Ms, p99Ms: opsOut[o.name].p99Ms }))) } : {}),
  };
}

const arrivalsInWindow = (lat: number[][], err: number[]) => lat.reduce((s, l) => s + l.length, 0) + err.reduce((s, e) => s + e, 0);

// Every engine result goes through the no-route rule (src/sim/noroute.ts).
export function simulate(graphIn: DesignGraph, testCaseIn: TestCase, opts: SimulateOptions = {}, pick: Pick = typical): TracedResult {
  const graph = DesignGraph.parse(graphIn);
  const tc = TestCase.parse(testCaseIn);
  const unserved = opts.trace ? unservedOps(graph, tc).map((u) => u.op) : [];
  return failUnrouted(graph, tc, simulateRaw(graph, tc, opts, pick, unserved));
}

// Per-window tallies for SimResult.series. Utilisation is each node's busiest unit class, as in the
// totals; a queue's consumers count as one more class.
function newTally(durationS: number, f: number, durationMs: number, nOps: number, nNodes: number, nClasses: number) {
  const windowS = windowFor(durationS);
  const wMs = windowS * f * 1000;
  const nW = Math.max(1, Math.ceil(durationMs / wMs - 1e-9));
  const at = (t: number) => Math.min(nW - 1, Math.max(0, Math.floor(t / wMs)));
  const arrivals = new Array<number>(nW).fill(0);
  const lat = Array.from({ length: nW }, () => Array.from({ length: nOps }, () => [] as number[]));
  const err = Array.from({ length: nW }, () => new Array<number>(nOps).fill(0));
  const lost = Array.from({ length: nW }, () => new Array<number>(nOps).fill(0));
  // Busy time per (node, window, class); the last class slot is a queue's consumers.
  const K = nClasses + 1;
  const busy = new Float64Array(nNodes * nW * K);
  const lags = Array.from({ length: nW }, () => [] as number[]);
  return {
    arrive: (t: number) => arrivals[at(t)]++,
    done: (t0: number, op: number, ok: boolean, ms: number) => (ok ? lat[at(t0)][op].push(ms) : err[at(t0)][op]++),
    work: (node: number, cls: number, t: number, ms: number) => (busy[(node * nW + at(t)) * K + cls] += ms),
    lose: (t0: number, op: number) => lost[at(t0)][op]++,
    late: (t0: number, ms: number) => lags[at(t0)].push(ms),
    drain: (node: number, t0: number, work: number) => (busy[(node * nW + at(t0)) * K + K - 1] += work),
    out: (opNames: string[], nodeIds: (readonly [string, number])[], hasLag: boolean): Series => ({
      windowS,
      windows: arrivals.map((n, w) => {
        const span = Math.max(1e-9, Math.min(wMs, durationMs - w * wMs)); // the last window may be short
        const ops: Series["windows"][number]["ops"] = {};
        opNames.forEach((name, o) => {
          const xs = Float64Array.from(lat[w][o]).sort();
          const count = xs.length + err[w][o];
          ops[name] = { count, p99Ms: round(quantileSorted(xs, 0.99)), errorRate: count ? round((err[w][o] + lost[w][o]) / count, 6) : 0 };
        });
        const nodes: Record<string, number> = {};
        nodeIds.forEach(([id, i]) => {
          let top = 0;
          for (let k = 0; k < K; k++) top = Math.max(top, busy[(i * nW + w) * K + k]);
          nodes[id] = round(top / span, 6);
        });
        const lagW = hasLag ? { queueLagP99Ms: round(quantileSorted(Float64Array.from(lags[w]).sort(), 0.99)) } : {};
        return { atS: round(w * windowS, 3), rps: round(n / (span / 1000)), ops, nodes, ...lagW };
      }),
    }),
  };
}
