// The analytical layer: instant results while a design is edited. Flows from the open-loop arrivals
// give each node its arrival rate (utilisation law, bottleneck law). Each unit is one queue with c
// workers: M/M/c (Erlang C) when service is exponential, Allen-Cunneen otherwise. Latency
// distributions are built on a lattice (series = convolution, parallel = max, cache = mixture), so
// percentiles come out as well as means. Sojourn times along a path are taken as independent, which
// holds exactly for tandem M/M/1 queues (Jackson networks) and approximately elsewhere.
import { failUnrouted } from "./noroute";
import { DesignGraph, TestCase, graphHash, type NodeMetrics, type OpMetrics, type SimResult } from "@/src/contracts";
import * as D from "./dist";
import { evaluateInvariants, histogramEdges, lagOps, limiterWarnings, markBottlenecks, round, saturationWarnings } from "./metrics";
import { bill } from "./bill";
import { buildModel, classShares, computeFlows, groupsFor, isCacheLike, MAX_DEPTH, opLoads, passOf, typical, unitCalls, type Boxes, type OpLoad, type Pick, type ResolvedEdge, type ResolvedNode } from "./model";
import { station, type Station } from "./queueing";

const GRID_POINTS = 4096;
const TAIL_FACTOR = 14; // grid reaches this many mean response times per node: exponential tail mass e^-14

type Kind = "read" | "write";
type Visit = { d: D.Dist; pMiss: number; hitD: D.Dist; missD: D.Dist };

// The engine without the served-by rule: queueing tests on fixtures that end at an app server use it.
export function analyseRaw(graphIn: DesignGraph, testCaseIn: TestCase, pick: Pick = typical): SimResult {
  const graph = DesignGraph.parse(graphIn);
  const tc = TestCase.parse(testCaseIn);
  const model = buildModel(graph, pick);
  const ops = opLoads(tc);
  const flows = computeFlows(model, ops);
  const warnings = [...model.warnings];
  if (flows.cycle) warnings.push(`cycle: call chains deeper than ${MAX_DEPTH} were cut`);
  if (tc.failures.length > 0 || tc.load.burst) warnings.push("analytical layer ignores bursts and failures: run the simulation");
  if (tc.schedule?.length) warnings.push("analytical layer uses the steady rate, not the schedule: run the simulation for the timeline");
  const windowS: [number, number] = [tc.load.warmupS, tc.load.durationS];

  // Stations: one per unit class.
  const stations = new Map<string, Station[]>();
  for (const n of model.nodes.values()) {
    stations.set(
      n.id,
      n.classes.map((_, i) => {
        const { read: lr, write: lw } = unitCalls(flows, n, i);
        const lam = lr + lw;
        const meanMs = lam > 0 ? (lr * n.readMs + lw * n.writeMs) / lam : n.readMs;
        const e2 = lam > 0 ? (lr * n.readMs ** 2 + lw * n.writeMs ** 2) / lam * (1 + n.cv * n.cv) : 0;
        const cs2 = meanMs > 0 && lam > 0 ? e2 / meanMs ** 2 - 1 : 1;
        return station({ lambdaPerS: lam, meanMs, cs2, servers: n.servers, maxQueue: n.maxQueue, windowS });
      }),
    );
  }
  if ([...model.nodes.values()].some((n) => n.maxQueue !== undefined && stations.get(n.id)!.some((s) => !s.saturated)))
    warnings.push("analytical layer treats maxQueue as unbounded below saturation");

  // Grid wide enough for every node on a path plus the network (and the station waits, if counted).
  let rtts = 1;
  let maxFan = 1;
  for (const list of model.out.values()) {
    for (const e of list) {
      rtts += e.rttMs * 2;
      maxFan = Math.max(maxFan, e.fanout);
    }
  }
  const inDegree = new Map<string, number>();
  for (const list of model.out.values()) for (const e of list) inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
  const gridFor = (waits: boolean, only?: Set<string>): D.Grid => {
    let tmax = rtts;
    for (const n of model.nodes.values()) {
      if (only && !only.has(n.id)) continue;
      const st = stations.get(n.id)!;
      let worst = 0;
      for (const s of st) {
        const svc = Math.max(n.readMs, n.writeMs);
        const extra = !waits ? 0 : s.wait.kind === "uniform" ? s.wait.toMs : s.wait.kind === "fixed" ? s.wait.ms : 0;
        worst = Math.max(worst, extra + (TAIL_FACTOR + Math.log(maxFan)) * ((waits ? s.meanWaitMs : 0) + svc));
      }
      tmax += (worst + n.missPenaltyMs) * Math.max(1, inDegree.get(n.id) ?? 0);
    }
    return { dt: tmax / GRID_POINTS, n: GRID_POINTS };
  };
  const grid = gridFor(true);
  const zero = D.delta(grid, 0);

  const waitOf = (g: D.Grid, s: Station): D.Dist =>
    s.wait.kind === "tail" ? D.waitDist(g, s.wait.pWait, s.wait.tailMeanMs) : s.wait.kind === "fixed" ? D.delta(g, s.wait.ms) : D.uniformDist(g, s.wait.fromMs, s.wait.toMs);

  // The call-tree traversal. With waits it gives response times; without, the same tree with every
  // station wait set to zero: service, network and fan-out only (a queue consumer's service demand).
  // Each runs on its own grid, so short service times keep their resolution beside huge waits.
  const traversal = (grid: D.Grid, waits: boolean) => {
    const zero = D.delta(grid, 0);
    const respMemo = new Map<string, D.Dist>();
    const at = (boxes?: Boxes) => (boxes ? `|${boxes.first}+${boxes.count}` : ""); // a capped arrow meets only some units
    const response = (n: ResolvedNode, kind: Kind, boxes?: Boxes): D.Dist => {
      const k = `${n.id}|${kind}${at(boxes)}`;
      let d = respMemo.get(k);
      if (!d) {
        if (n.classes.length === 0) d = zero;
        else {
          const svc = D.serviceDist(grid, kind === "read" ? n.readMs : n.writeMs, n.cv);
          const st = stations.get(n.id)!;
          const capped = boxes && classShares(n, boxes);
          d = D.mix(n.classes.map((cl, i) => [capped ? capped[i] : kind === "read" ? cl.readShare : cl.writeShare, D.convolve(grid, waits ? waitOf(grid, st[i]) : zero, svc)] as [number, D.Dist]));
        }
        respMemo.set(k, d);
      }
      return d;
    };

    const visitMemo = new Map<string, Visit>();
    const visit = (nodeId: string, op: OpLoad, depth: number, boxes?: Boxes): Visit => {
      const k = `${nodeId}|${op.name}${at(boxes)}`;
      const hit = visitMemo.get(k);
      if (hit) return hit;
      const n = model.nodes.get(nodeId)!;
      const resp = response(n, op.kind, boxes);
      let v: Visit;
      if (depth > MAX_DEPTH) v = { d: zero, pMiss: 0, hitD: zero, missD: zero };
      else if (n.type === "queue") v = { d: resp, pMiss: 0, hitD: resp, missD: resp };
      else if (isCacheLike(n.type)) {
        // A CDN miss first travels back to the origin region (missPenaltyMs; 0 for an in-region cache).
        const missD = D.shift(grid, D.convolve(grid, resp, seq(nodeId, op, depth)), n.missPenaltyMs);
        const pMiss = op.kind === "write" ? 1 : 1 - n.hitRate;
        v = { d: D.mix([[1 - pMiss, resp], [pMiss, missD]]), pMiss, hitD: resp, missD };
      } else {
        const d = D.convolve(grid, resp, seq(nodeId, op, depth));
        v = { d, pMiss: 0, hitD: d, missD: d };
      }
      visitMemo.set(k, v);
      return v;
    };

    // One call along an edge with fanout k: the caller waits for the slowest of k copies.
    const edgeCall = (e: ResolvedEdge, op: OpLoad, depth: number): Visit => {
      const v = visit(e.to, op, depth + 1, e.boxes);
      const k = e.fanout;
      const d = D.shift(grid, D.maxOfCopies(v.d, k), e.rttMs);
      if (v.pMiss <= 0 || v.pMiss >= 1) return { d, pMiss: v.pMiss >= 1 ? 1 : 0, hitD: d, missD: d };
      const pAllHit = Math.pow(1 - v.pMiss, k);
      const hitD = D.shift(grid, D.maxOfCopies(v.hitD, k), e.rttMs);
      // Given at least one miss: (all - P(all hit) * allHit) / P(any miss).
      const missD = D.normalise(D.mix([[1, d], [-pAllHit, hitD]]).map((x) => Math.max(0, x)));
      return { d, pMiss: 1 - pAllHit, hitD, missD };
    };

    // A node's outgoing groups, run in order. Branches on the outcome of any cache call a later
    // missOf edge depends on.
    const seq = (nodeId: string, op: OpLoad, depth: number): D.Dist => {
      const groups = groupsFor(model, nodeId, op.name).map((g) => g.filter((e) => !e.async));
      const referenced = new Set(groups.flat().map((e) => e.missOf).filter((x): x is string => !!x));
      const from = (i: number, hits: Map<string, boolean>): D.Dist => {
        if (i >= groups.length) return zero;
        const group = groups[i].filter((e) => !(e.missOf && hits.get(e.missOf) === true));
        const calls = group.map((e) => ({ e, v: edgeCall(e, op, depth) }));
        const refs = calls.filter((c) => referenced.has(c.e.id) && c.v.pMiss > 0 && c.v.pMiss < 1).slice(0, 6);
        const parts: [number, D.Dist][] = [];
        for (let mask = 0; mask < 1 << refs.length; mask++) {
          let w = 1;
          const next = new Map(hits);
          const chosen = new Map<string, D.Dist>();
          refs.forEach((c, j) => {
            const miss = (mask >> j) & 1;
            w *= miss ? c.v.pMiss : 1 - c.v.pMiss;
            next.set(c.e.id, !miss);
            chosen.set(c.e.id, miss ? c.v.missD : c.v.hitD);
          });
          for (const c of calls) if (referenced.has(c.e.id) && !next.has(c.e.id)) next.set(c.e.id, c.v.pMiss === 0);
          if (w <= 0) continue;
          const g = calls.length ? D.maxOf(calls.map((c) => chosen.get(c.e.id) ?? c.v.d)) : zero;
          parts.push([w, D.convolve(grid, g, from(i + 1, next))]);
        }
        return D.mix(parts);
      };
      return from(0, new Map());
    };
    return { seq, edgeCall };
  };
  // The boxes a call waits for, from a box or along one arrow. Each operation is timed on a grid sized
  // by these and no others, so a slow box elsewhere cannot make the steps wider than what is measured.
  const waitsFor = (id: string, op: OpLoad, reached = new Set<string>(), depth = 0): Set<string> => {
    if (depth > MAX_DEPTH) return reached;
    for (const e of groupsFor(model, id, op.name).flat()) if (!e.async) alongArrow(e, op, reached, depth);
    return reached;
  };
  const alongArrow = (e: ResolvedEdge, op: OpLoad, reached = new Set<string>(), depth = 0): Set<string> => {
    const again = reached.has(e.to);
    reached.add(e.to);
    return again || model.nodes.get(e.to)!.type === "queue" ? reached : waitsFor(e.to, op, reached, depth + 1);
  };
  const timed = new Map<number, { g: D.Grid } & ReturnType<typeof traversal>>();
  const timing = (reached: Set<string>) => {
    const g = gridFor(true, reached);
    let t = timed.get(g.dt);
    if (!t) timed.set(g.dt, (t = { g, ...traversal(g, true) }));
    return t;
  };
  // A queue consumer's service demand for one operation: the first two moments of the work behind it.
  const demand = (queueId: string, op: OpLoad): { mean: number; second: number } => {
    const g = gridFor(false, waitsFor(queueId, op));
    const d = traversal(g, false).seq(queueId, op, 0);
    return { mean: D.mean(g, d), second: D.secondMoment(g, d) };
  };

  // Operations.
  const measuredS = Math.max(0, tc.load.durationS - tc.load.warmupS);
  const blockOf = (id: string) => 1 - stations.get(id)!.reduce((p, s, i) => p * (1 - s.blockProb * shareOfCalls(model.nodes.get(id)!, i)), 1);
  const opsOut: Record<string, OpMetrics> = {};
  const opDists = new Map<string, D.Dist>();
  for (const op of ops) {
    const { g: grid, seq } = timing(model.clients.reduce((r, c) => waitsFor(c, op, r), new Set<string>()));
    const d = model.clients.length ? D.mix(model.clients.map((c) => [1 / model.clients.length, seq(c, op, 0)] as [number, D.Dist])) : zero;
    opDists.set(op.name, d);
    const vis = flows.visited.get(op.name)!;
    let ok = 1;
    let rhoMax = 0;
    for (const id of vis) {
      ok *= 1 - blockOf(id);
      const n = model.nodes.get(id)!;
      ok *= passOf(n, op.name); // a rate limiter rejects what it does not let through
      if (n.maxQueue === undefined) rhoMax = Math.max(rhoMax, ...stations.get(id)!.map((s) => s.rho));
    }
    // Async work with no queue to hold it: a request whose hand-off is turned away counts as failed. The
    // rate says how many each request makes; below one, it is the chance of making it at all.
    for (const h of flows.handoffs.filter((x) => x.op === op)) {
      let done = 1;
      for (const id of h.touched) done *= (1 - blockOf(id)) * passOf(model.nodes.get(id)!, op.name);
      const calls = h.rate / op.rate;
      ok *= calls >= 1 ? Math.pow(done, calls) : 1 - calls * (1 - done);
    }
    const p99 = D.quantile(grid, d, 0.99);
    opsOut[op.name] = {
      count: Math.round(op.rate * measuredS),
      meanMs: round(D.mean(grid, d)),
      p50Ms: round(D.quantile(grid, d, 0.5)),
      p95Ms: round(D.quantile(grid, d, 0.95)),
      p99Ms: round(p99),
      throughputRps: round((op.rate * ok) / Math.max(1, rhoMax)),
      errorRate: round(1 - ok, 6),
      histogram: histogramFromDist(grid, d, p99),
    };
  }

  // Queues: consumers form their own station; their service is the downstream work.
  const nodeRho = new Map<string, number>();
  for (const n of model.nodes.values()) nodeRho.set(n.id, Math.max(0, ...stations.get(n.id)!.map((s) => s.rho)));
  let queueLagMs: SimResult["queueLagMs"];
  type LagPart = { w: number; g: D.Grid; d: D.Dist };
  const lagParts: LagPart[] = [];
  // The same, for each operation a lag check names: its own work, behind the whole queue's line.
  const ownLag = new Map<string, LagPart[]>(lagOps(tc).map((op) => [op, []]));
  const mixed = (parts: LagPart[]) => {
    const g = parts.reduce<D.Grid>((acc, p) => (p.g.dt > acc.dt ? p.g : acc), parts[0]?.g ?? grid);
    const wsum = parts.reduce((s, p) => s + p.w, 0);
    const lag = wsum > 0 ? D.mix(parts.map((p) => [p.w / wsum, D.rebin(p.g, p.d, g)])) : zero;
    return { p50Ms: round(D.quantile(g, lag, 0.5)), p99Ms: round(D.quantile(g, lag, 0.99)) };
  };
  for (const n of model.nodes.values()) {
    if (n.type !== "queue") continue;
    const into = flows.consumed.get(n.id) ?? new Map<string, number>();
    const rate = [...into.values()].reduce((s, r) => s + r, 0);
    // Weighted by what each operation puts on this queue: one that never enters it adds nothing.
    const mine = ops.filter((op) => (into.get(op.name) ?? 0) > 0).map((op) => ({ op, share: into.get(op.name)! / rate }));
    // A consumer's service is the downstream service demand (no downstream station waits), so a
    // saturated node downstream shows as its own utilisation, not the queue's. The lag still uses the
    // full downstream response, waits included.
    const { g: grid, seq } = timing(mine.reduce((r, { op }) => waitsFor(n.id, op, r), new Set<string>()));
    const down = mine.length ? D.mix(mine.map(({ op, share }) => [share, seq(n.id, op, 0)] as [number, D.Dist])) : zero;
    const work = mine.map(({ op, share }) => ({ share, ...demand(n.id, op) }));
    const m = work.reduce((s, w) => s + w.share * w.mean, 0);
    const cs2 = m > 0 ? work.reduce((s, w) => s + w.share * w.second, 0) / (m * m) - 1 : 1;
    const st = station({ lambdaPerS: rate, meanMs: m, cs2, servers: n.consumers, windowS });
    nodeRho.set(n.id, Math.max(nodeRho.get(n.id)!, st.rho));
    const extra = st.wait.kind === "uniform" ? st.wait.toMs : 0;
    const lagGrid: D.Grid = { dt: Math.max(grid.dt, (extra + TAIL_FACTOR * (st.meanWaitMs + D.mean(grid, down)) + 1) / GRID_POINTS), n: GRID_POINTS };
    const lag = D.convolve(lagGrid, waitOf(lagGrid, st), D.rebin(grid, down, lagGrid));
    if (rate > 0) lagParts.push({ w: rate, g: lagGrid, d: lag });
    for (const { op, share } of mine) ownLag.get(op.name)?.push({ w: share * rate, g: lagGrid, d: D.convolve(lagGrid, waitOf(lagGrid, st), D.rebin(grid, seq(n.id, op, 0), lagGrid)) });
  }
  for (const h of flows.handoffs) {
    const { g, edgeCall } = timing(alongArrow(h.edge, h.op));
    const part = { w: h.rate / h.edge.fanout, g, d: edgeCall(h.edge, h.op, 0).d };
    lagParts.push(part);
    ownLag.get(h.op.name)?.push(part);
  }
  if (lagParts.length || graph.nodes.some((n) => n.type === "queue")) {
    queueLagMs = mixed(lagParts);
  }
  const opLagMs = Object.fromEntries([...ownLag].filter(([, parts]) => parts.length).map(([op, parts]) => [op, mixed(parts)]));

  const nodes = markBottlenecks(
    graph.nodes.map((gn): NodeMetrics => {
      const c = flows.calls.get(gn.id)!;
      const rate = gn.type === "client" ? tc.load.rps / model.clients.length : c.read + c.write;
      return { id: gn.id, utilisation: round(nodeRho.get(gn.id) ?? 0, 6), throughputRps: round(rate), bottleneck: false };
    }),
  );
  warnings.push(...limiterWarnings([...model.nodes.values()].map((n) => {
    const c = flows.calls.get(n.id)!;
    return { n, offered: c.read + c.write, rejected: [...(flows.offered.get(n.id) ?? [])].reduce((t, [op, rate]) => t + rate * (1 - passOf(n, op)), 0), writes: c.write };
  }), ops.some((o) => o.clients !== undefined)));
  const sat = saturationWarnings(nodes);
  warnings.push(...sat);
  if (sat.length) warnings.push("unstable: saturated queues grow without bound; latencies are a fluid estimate over the test window");

  const monthlyCostUsd = round(bill(model, flows, tc).totalUsd, 2);
  return {
    version: 1,
    method: "analytical",
    graphHash: graphHash(graph),
    testCaseId: tc.id,
    seed: tc.seed,
    ops: opsOut,
    nodes,
    monthlyCostUsd,
    ...(queueLagMs ? { queueLagMs } : {}),
    ...(Object.keys(opLagMs).length ? { opLagMs } : {}),
    invariants: evaluateInvariants(tc, opsOut, monthlyCostUsd, queueLagMs, opLagMs),
    warnings,
  };
}

// Share of a node's calls that reach unit class i (both kinds pooled; used for rejection rates).
function shareOfCalls(n: ResolvedNode, i: number): number {
  const cl = n.classes[i];
  return (cl.readShare + cl.writeShare) / 2;
}

function histogramFromDist(grid: D.Grid, d: D.Dist, p99: number) {
  const max = (d.length - 1) * grid.dt;
  const edges = histogramEdges(p99, max);
  const counts = new Array(edges.length - 1).fill(0);
  let b = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i * grid.dt;
    while (b < counts.length - 1 && t >= edges[b + 1]) b++;
    counts[b] += d[i];
  }
  // Shares of requests, in parts per million, so the histogram stays integer like the DES one.
  return { binEdgesMs: edges, counts: counts.map((c) => Math.round(c * 1e6)) };
}

// Every engine result goes through the no-route rule (src/sim/noroute.ts).
export function analyse(graphIn: DesignGraph, testCaseIn: TestCase, pick: Pick = typical): SimResult {
  return failUnrouted(DesignGraph.parse(graphIn), TestCase.parse(testCaseIn), analyseRaw(graphIn, testCaseIn, pick));
}
