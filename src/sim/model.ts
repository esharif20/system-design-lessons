// Resolves a design graph against the catalogue into the plain numbers both the analytical layer and
// the DES run on: units (separate queues), servers per unit, mean service times, routing classes,
// costs and the outgoing edges per node and operation. Also computes expected call rates (flows).
import type { DesignGraph, GraphEdge, TestCase } from "@/src/contracts";
import { getProfile, PROTOCOL_RTT_MS, type Profile, type Range } from "./catalogue";

// How a catalogue range becomes one number: `typical` for analytical and DES runs, a draw for Monte Carlo.
export type Pick = (range: Range, key: string) => number;
export const typical: Pick = (range) => range.typical;

export const SECONDS_PER_MONTH = 730 * 3600; // the month cloud price lists use
export const MAX_DEPTH = 32; // deeper call chains mean a cycle

// Units of one class are interchangeable. A database has leaders (all writes, a share of reads) and
// followers (reads only); a worker pool some of whose boxes a Kafka queue cannot reach is split where
// that changes (see readPartitions); every other node has one class.
export type UnitClass = { first: number; count: number; readShare: number; writeShare: number };

// `count` of `unit` at `usd` each, every month.
export type Rent = { product: string; unit: "machine" | "GB"; count: number; usd: number };

export type ResolvedNode = {
  id: string;
  type: DesignGraph["nodes"][number]["type"];
  units: number;
  servers: number; // workers per unit sharing its queue
  classes: UnitClass[];
  readMs: number;
  writeMs: number;
  cv: number;
  hitRate: number; // caches and CDNs
  missPenaltyMs: number; // CDNs: the origin round trip a miss adds; 0 elsewhere
  consumers: number; // queues only
  maxQueue?: number;
  limitRps: number; // rate limiters: requests a second let through, for each client where the load names them; Infinity elsewhere
  pass: number; // rate limiters: share of arrivals let through at this load (set by computeFlows); 1 elsewhere
  passes: Map<string, number>; // the same share for each operation, where they differ (see passOf)
  indexLagMs?: number; // search indexes: time until a write is searchable
  usdPerMonth: number; // everything in `rent`
  rent: Rent[]; // what this box pays for by the month, whatever the load
  usdPerCall: number;
  usdPerWriteCall: number;
};

// A hit answers here; only a miss (or any write) takes the node's outgoing arrows.
export const isCacheLike = (type: string): boolean => type === "cache" || type === "cdn";

// `boxes`: the first of the units this arrow's calls can reach, and how many, counting round from the
// last to the first. Set only where that is fewer than all of them.
export type Boxes = { first: number; count: number };
export type ResolvedEdge = GraphEdge & { rttMs: number; boxes?: Boxes };

export type Model = {
  nodes: Map<string, ResolvedNode>;
  out: Map<string, ResolvedEdge[]>;
  clients: string[];
  warnings: string[];
  groupCache: Map<string, ResolvedEdge[][]>;
};

export type OpLoad = { name: string; kind: "read" | "write"; rate: number; clients?: number };

// The share of one operation's arrivals a limiter lets through.
export const passOf = (n: ResolvedNode, op: string): number => n.passes.get(op) ?? n.pass;

// A limiter that keeps its counts in a cache asks it about every request. Such an arrow is a check, not
// a place the request is served: it goes from a limiter to a cache with nothing behind it, while the
// request itself goes on to another box. `edges`: the arrows one operation takes.
export function counterChecks(edges: readonly GraphEdge[], typeOf: (id: string) => string | undefined): Set<string> {
  const out = new Set<string>();
  for (const e of edges) {
    if (typeOf(e.from) !== "rate_limiter" || typeOf(e.to) !== "cache") continue;
    const goesOn = edges.some((x) => x.from === e.from && typeOf(x.to) !== "cache");
    const holdsCopies = edges.some((x) => x.from === e.to || x.missOf === e.id);
    if (goesOn && !holdsCopies) out.add(e.id);
  }
  return out;
}

// One partition is read by one box of a pool at a time, so boxes past the partition count get nothing
// from that queue: they sit idle, and cost what they cost. Only for queues that have partitions. Queues
// feeding one pool each start where the last one's boxes end, as a rebalance would spread them.
const PARTITIONED = new Set(["kafka"]);
function readPartitions(graph: DesignGraph, nodes: Map<string, ResolvedNode>, out: Map<string, ResolvedEdge[]>, warnings: string[]): void {
  const queues = graph.nodes.filter((n) => n.type === "queue" && PARTITIONED.has(n.profile));
  for (const pool of nodes.values()) {
    if (pool.type !== "worker" && pool.type !== "app_server") continue;
    const cuts = new Set<number>();
    let first = 0;
    for (const q of queues) {
      const arrows = (out.get(q.id) ?? []).filter((e) => e.to === pool.id);
      const count = nodes.get(q.id)!.units;
      if (!arrows.length || count >= pool.units) continue;
      for (const e of arrows) e.boxes = { first, count };
      warnings.push(`idle: ${pool.id} has ${pool.units} boxes, and ${q.id} has ${count} partition${count === 1 ? "" : "s"} for them to read, one box to each`);
      cuts.add(first);
      first = (first + count) % pool.units;
      cuts.add(first);
    }
    if (!cuts.size) continue;
    const starts = [...cuts.add(0)].sort((a, b) => a - b);
    pool.classes = starts.map((from, i) => {
      const count = (starts[i + 1] ?? pool.units) - from;
      return { first: from, count, readShare: count / pool.units, writeShare: count / pool.units };
    });
  }
}

// Whether a call along an arrow with these boxes can reach a unit, and the share of its calls each
// class of units takes.
export const reachesUnit = (n: ResolvedNode, boxes: Boxes | undefined, unit: number): boolean => !boxes || (unit - boxes.first + n.units) % n.units < boxes.count;
export const classShares = (n: ResolvedNode, boxes: Boxes): number[] => n.classes.map((c) => (reachesUnit(n, boxes, c.first) ? c.count / boxes.count : 0));

export function buildModel(graph: DesignGraph, pick: Pick = typical): Model {
  const warnings: string[] = [];
  const nodes = new Map<string, ResolvedNode>();
  for (const n of graph.nodes) nodes.set(n.id, resolveNode(n, pick));

  const out = new Map<string, ResolvedEdge[]>();
  const byId = new Map(graph.edges.map((e) => [e.id, e]));
  for (const e of graph.edges) {
    const from = nodes.get(e.from);
    const to = nodes.get(e.to);
    if (!from || !to) {
      warnings.push(`ignored edge ${e.id}: unknown node`);
      continue;
    }
    if (to.type === "client" || e.from === e.to) {
      warnings.push(`ignored edge ${e.id}: ${e.from === e.to ? "self-loop" : "into a client"}`);
      continue;
    }
    let missOf = e.missOf;
    if (missOf !== undefined) {
      const ref = byId.get(missOf);
      if (!ref || ref.from !== e.from || ref.order >= e.order) {
        warnings.push(`ignored missOf on edge ${e.id}: ${missOf} is not an earlier edge from ${e.from}`);
        missOf = undefined;
      } else if (!isCacheLike(nodes.get(ref.to)?.type ?? "")) {
        warnings.push(`edge ${e.id}: missOf ${missOf} does not lead to a cache, so it never misses`);
      }
    }
    const list = out.get(e.from) ?? [];
    list.push({ ...e, missOf, rttMs: pick(PROTOCOL_RTT_MS[e.protocol], `edge:${e.id}:rtt`) });
    out.set(e.from, list);
  }

  readPartitions(graph, nodes, out, warnings);

  const clients = graph.nodes.filter((n) => n.type === "client").map((n) => n.id);
  if (clients.length === 0) warnings.push("no client: nothing sends requests");

  // Unconnected: not reachable from any client.
  const seen = new Set<string>(clients);
  const stack = [...clients];
  while (stack.length) {
    for (const e of out.get(stack.pop()!) ?? []) {
      if (seen.has(e.to)) continue;
      seen.add(e.to);
      stack.push(e.to);
    }
  }
  for (const n of graph.nodes) if (!seen.has(n.id)) warnings.push(`unconnected: ${n.id}`);

  return { nodes, out, clients, warnings, groupCache: new Map() };
}

function resolveNode(n: DesignGraph["nodes"][number], pick: Pick): ResolvedNode {
  const p = getProfile(n.type, n.profile);
  const prm = n.params as Record<string, number | undefined>;
  const key = (k: string) => `node:${n.id}:${k}`;
  let readMs = pick(p.readMs, key("readMs"));
  let writeMs = pick(p.writeMs, key("writeMs"));
  let usdPerCall = pick(p.usdPerCall, key("usdPerCall"));
  if (p.llm) {
    const outTokens = prm.outputTokens ?? p.llm.outputTokens;
    const inTokens = prm.inputTokens ?? p.llm.inputTokens;
    if (n.profile !== "generic") {
      readMs = writeMs = pick(p.llm.ttftMs, key("ttftMs")) + (outTokens / pick(p.llm.outputTokensPerS, key("tps"))) * 1000;
    }
    usdPerCall =
      (inTokens * pick(p.llm.usdPerMInputTokens, key("usdIn")) + outTokens * pick(p.llm.usdPerMOutputTokens, key("usdOut"))) / 1e6;
  }
  if (prm.serviceMs !== undefined) readMs = writeMs = prm.serviceMs;

  let units = prm.instances ?? p.defaults.instances;
  let classes: UnitClass[] = [{ first: 0, count: units, readShare: 1, writeShare: 1 }];
  if (n.type === "client") units = 0;
  if (n.type === "queue") units = prm.partitions ?? p.defaults.instances;
  if (n.type === "llm_call" || n.type === "cdn" || n.type === "object_store") units = 1;
  if (n.type === "search_index") units = prm.shards ?? p.defaults.instances; // load spread over shards
  if (n.type === "database") {
    // Writes go to the leader of a shard; reads spread over every copy (leader included).
    const replicas = prm.replicas ?? 1;
    const shards = prm.shards ?? 1;
    units = replicas * shards;
    classes = [{ first: 0, count: shards, readShare: 1 / replicas, writeShare: 1 }];
    if (replicas > 1) classes.push({ first: shards, count: shards * (replicas - 1), readShare: (replicas - 1) / replicas, writeShare: 0 });
  } else {
    classes = units > 0 ? [{ first: 0, count: units, readShare: 1, writeShare: 1 }] : [];
  }

  const servers = prm.concurrency ?? p.defaults.concurrency;
  // More work at once in a database takes more cores, and a managed database's price doubles as its
  // vCPUs do (the source beside usdPerInstanceMonth). The catalogue's price is for the smallest size.
  const size = n.type === "database" ? Math.max(1, servers / p.defaults.concurrency) : 1;

  const rent = rentOf(n, p, units, size, (range, k) => pick(range, key(k)));

  return {
    id: n.id,
    type: n.type,
    units,
    servers,
    classes,
    readMs,
    writeMs,
    cv: p.serviceCv,
    hitRate: isCacheLike(n.type) ? (prm.hitRate ?? (p.hitRate ? pick(p.hitRate, key("hitRate")) : 0)) : 0,
    missPenaltyMs: p.missPenaltyMs ? pick(p.missPenaltyMs, key("missPenaltyMs")) : 0,
    consumers: n.type === "queue" ? (prm.consumers ?? p.defaults.consumers) : 0,
    maxQueue: prm.maxQueue,
    limitRps: n.type === "rate_limiter" ? (prm.rps ?? p.limitRps ?? Infinity) : Infinity,
    pass: 1,
    passes: new Map(),
    ...(p.indexLagMs ? { indexLagMs: pick(p.indexLagMs, key("indexLagMs")) } : {}),
    usdPerMonth: rent.reduce((t, l) => t + l.count * l.usd, 0),
    rent,
    usdPerCall,
    usdPerWriteCall: p.usdPerWriteCall ? pick(p.usdPerWriteCall, key("usdPerWriteCall")) : usdPerCall,
  };
}

// The machines and disk behind a box: at least the smallest cluster of its kind, and its copies.
function rentOf(n: DesignGraph["nodes"][number], p: Profile, units: number, size: number, pick: Pick): Rent[] {
  const prm = n.params as Record<string, number | undefined>;
  const out: Rent[] = [];
  const each = pick(p.usdPerInstanceMonth, "usdPerMonth") * size;
  const { min = 0, copies = 1, unitsPerMachine = 1 } = p.cluster ?? {};
  // A database's read replicas are copies already.
  const kept = n.type === "database" ? (units * Math.max(copies, prm.replicas ?? 1)) / (prm.replicas ?? 1) : units * copies;
  const machines = units ? Math.max(min, Math.ceil(kept / unitsPerMachine)) : 0;
  if (each > 0 && machines) out.push({ product: `${p.product ?? p.id}${size > 1 ? ` × ${+size.toFixed(2)} the size` : ""}`, unit: "machine", count: machines, usd: each });
  if (p.disk && machines) out.push({ product: "Storage", unit: "GB", count: machines * p.disk.gb, usd: pick(p.disk.usdPerGbMonth, "usdPerDiskGb") });
  const stored = prm.storedGb ?? p.storedGb ?? 0;
  if (p.usdPerGbMonth && stored) out.push({ product: "Storage", unit: "GB", count: stored, usd: pick(p.usdPerGbMonth, "usdPerGb") });
  return out;
}

// Outgoing edges an operation takes from a node, grouped by `order` ascending.
export function groupsFor(model: Model, nodeId: string, op: string): ResolvedEdge[][] {
  const k = `${nodeId}\u0000${op}`;
  let g = model.groupCache.get(k);
  if (!g) {
    const byOrder = new Map<number, ResolvedEdge[]>();
    for (const e of model.out.get(nodeId) ?? []) {
      if (e.ops && !e.ops.includes(op)) continue;
      const list = byOrder.get(e.order) ?? [];
      list.push(e);
      byOrder.set(e.order, list);
    }
    g = [...byOrder.keys()].sort((a, b) => a - b).map((o) => byOrder.get(o)!);
    model.groupCache.set(k, g);
  }
  return g;
}

// Probability that at least one of `fanout` calls to node `to` misses. Writes always pass a cache;
// nodes that are not caches never miss.
export function missProbability(model: Model, to: string, kind: "read" | "write", fanout: number): number {
  const n = model.nodes.get(to)!;
  if (!isCacheLike(n.type)) return 0;
  return kind === "write" ? 1 : 1 - Math.pow(n.hitRate, fanout);
}

// Probability that an edge runs, given which earlier edges of the same request were taken. A missOf
// edge runs unless its referenced call was made and hit.
export function runProbability(model: Model, e: ResolvedEdge, taken: Set<string>, kind: "read" | "write", byId: Map<string, ResolvedEdge>): number {
  if (!e.missOf || !taken.has(e.missOf)) return 1;
  const ref = byId.get(e.missOf)!;
  return missProbability(model, ref.to, kind, ref.fanout);
}

// Async work sent straight to a box that is not a queue: nothing holds it, so it is lost if that path
// fails and late if it is busy. `touched`: the nodes it needs to finish.
export type Handoff = { op: OpLoad; edge: ResolvedEdge; rate: number; touched: Set<string> };
export const isHandoff = (model: Model, e: ResolvedEdge): boolean => e.async && model.nodes.get(e.to)!.type !== "queue";

export type Flows = {
  calls: Map<string, { read: number; write: number }>; // calls per second arriving at each node
  capped: Map<string, { read: number; write: number }[]>; // the part of them that came from a capped queue, by unit class
  consumed: Map<string, Map<string, number>>; // messages per second the consumers of each queue take, per operation
  offered: Map<string, Map<string, number>>; // requests per second arriving at each rate limiter, per operation
  visited: Map<string, Set<string>>; // per operation, nodes its sync path touches
  handoffs: Handoff[];
  cycle: boolean;
};

// Expected call rates from the open-loop arrivals: Little's law and the utilisation law need these.
// A rate limiter lets through at most its limit, for each client of an operation that says how many it
// has, and across all the operations that do not. So its pass shares depend on what it is offered: flows are recomputed until every limiter's share settles (a chain of
// limiters settles in as many rounds as it is long).
export function computeFlows(model: Model, ops: OpLoad[]): Flows {
  const limiters = [...model.nodes.values()].filter((n) => Number.isFinite(n.limitRps));
  for (const n of limiters) {
    n.pass = 1;
    n.passes.clear();
  }
  const apart = ops.filter((o) => o.clients !== undefined);
  let flows = flowsOnce(model, ops);
  for (let round = 0; round < limiters.length + 1 && limiters.length; round++) {
    let moved = false;
    for (const n of limiters) {
      const c = flows.calls.get(n.id)!;
      const offered = c.read + c.write;
      const share = (rate: number, limit: number) => (rate > limit ? limit / rate : 1);
      const by = flows.offered.get(n.id) ?? new Map<string, number>();
      let shared = offered;
      for (const op of apart) {
        const rate = by.get(op.name) ?? 0;
        const own = share(rate, n.limitRps * op.clients!);
        if (Math.abs(own - passOf(n, op.name)) > 1e-12) moved = true;
        n.passes.set(op.name, own);
        shared -= rate;
      }
      const pass = share(shared, n.limitRps);
      if (Math.abs(pass - n.pass) > 1e-12) moved = true;
      n.pass = pass;
    }
    if (!moved) break;
    flows = flowsOnce(model, ops);
  }
  return flows;
}

function flowsOnce(model: Model, ops: OpLoad[]): Flows {
  const calls = new Map<string, { read: number; write: number }>();
  const capped: Flows["capped"] = new Map();
  const consumed = new Map<string, Map<string, number>>();
  const offered = new Map<string, Map<string, number>>();
  const visited = new Map<string, Set<string>>();
  const handoffs: Handoff[] = [];
  for (const id of model.nodes.keys()) calls.set(id, { read: 0, write: 0 });
  let cycle = false;

  const seq = (nodeId: string, op: OpLoad, rate: number, depth: number, sync: boolean, vis: Set<string>) => {
    if (rate <= 0) return;
    const groups = groupsFor(model, nodeId, op.name);
    const byId = new Map(groups.flat().map((e) => [e.id, e]));
    const taken = new Set(groups.flat().map((e) => e.id));
    for (const group of groups) {
      for (const e of group) {
        const m = rate * e.fanout * runProbability(model, e, taken, op.kind, byId);
        if (isHandoff(model, e)) {
          const touched = new Set<string>();
          if (m > 0) handoffs.push({ op, edge: e, rate: m, touched });
          visit(e.to, op, m, depth + 1, true, touched, e.boxes);
        } else visit(e.to, op, m, depth + 1, sync && !e.async, vis, e.boxes);
      }
    }
  };
  const visit = (nodeId: string, op: OpLoad, rate: number, depth: number, sync: boolean, vis: Set<string>, boxes?: Boxes) => {
    if (rate <= 0) return;
    if (depth > MAX_DEPTH) {
      cycle = true;
      return;
    }
    const n = model.nodes.get(nodeId)!;
    calls.get(nodeId)![op.kind] += rate;
    if (boxes) {
      const by = capped.get(nodeId) ?? n.classes.map(() => ({ read: 0, write: 0 }));
      classShares(n, boxes).forEach((share, i) => (by[i][op.kind] += rate * share));
      capped.set(nodeId, by);
    }
    if (sync) vis.add(nodeId);
    if (n.type === "queue") {
      const mine = consumed.get(nodeId) ?? new Map<string, number>();
      mine.set(op.name, (mine.get(op.name) ?? 0) + rate);
      consumed.set(nodeId, mine);
      seq(nodeId, op, rate, depth, false, vis); // consumers run later, outside the request
    } else if (isCacheLike(n.type)) {
      seq(nodeId, op, op.kind === "read" ? rate * (1 - n.hitRate) : rate, depth, sync, vis);
    } else if (n.type === "rate_limiter") {
      const mine = offered.get(nodeId) ?? new Map<string, number>();
      mine.set(op.name, (mine.get(op.name) ?? 0) + rate);
      offered.set(nodeId, mine);
      seq(nodeId, op, rate * passOf(n, op.name), depth, sync, vis);
    } else {
      seq(nodeId, op, rate, depth, sync, vis);
    }
  };

  for (const op of ops) {
    const vis = new Set<string>();
    for (const c of model.clients) seq(c, op, op.rate / model.clients.length, 0, true, vis);
    visited.set(op.name, vis);
  }
  return { calls, capped, consumed, offered, visited, handoffs, cycle };
}

// Calls a second reaching one unit of a class.
export function unitCalls(flows: Flows, n: ResolvedNode, i: number): { read: number; write: number } {
  const all = flows.calls.get(n.id)!;
  const cl = n.classes[i];
  const by = flows.capped.get(n.id);
  const own = by?.[i] ?? { read: 0, write: 0 };
  const rest = by ? { read: Math.max(0, all.read - by.reduce((s, c) => s + c.read, 0)), write: Math.max(0, all.write - by.reduce((s, c) => s + c.write, 0)) } : all;
  return { read: (rest.read * cl.readShare + own.read) / cl.count, write: (rest.write * cl.writeShare + own.write) / cl.count };
}

export function opLoads(testCase: TestCase): OpLoad[] {
  return testCase.load.operations.map((o) => ({ name: o.name, kind: o.kind, rate: testCase.load.rps * o.share, clients: o.clients }));
}
