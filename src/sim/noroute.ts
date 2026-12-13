// A request has to reach something that can serve it. Without this rule a request "finished"
// wherever its arrows ran out: at the client in 0 ms, or at a load balancer with a 2 ms p99, and a
// design with nothing behind its front door passed every check (GH-48). An operation is served when
// some path its arrows take from a client reaches a component of a type that can answer it
// (Operation.servedBy, or a default from its kind). Everything else fails every request.
// A compute node serves only an operation whose servedBy names its type, such as an ID an app
// server makes from its own clock and counter (GH-102). The defaults never name one, so a design
// judged by them is unchanged. Operation.profiles narrows it further to named profiles, so a test
// case can say a hard question needs a large model; a node of the right type with another profile
// does not serve it.
// A queue holds messages and does no work, so whatever takes them is a box of its own: its arrows go to
// a worker or an app server, and every operation that puts messages on it needs one (GH-116 reviews).
// Otherwise the queue's own consumers did the work for free, and leaving the worker out paid.
// A read also has to be served by a box the caller waits for. A queue replies before its messages are
// handled and an async arrow is not waited for at all, so what is read behind either never gets back.
import type { ComponentType, DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { ROLE } from "./catalogue";
import { evaluateInvariants } from "./metrics";
import { counterChecks } from "./model";

export type Unserved = {
  op: string;
  reason: string; // plain words: why nothing served it and what to add
  stoppedAt: string | null; // the node id the request got no further than; null when no client sends it anywhere
};

// Stores that hold data in their own right. A cache holds copies of what one of these holds.
const STORES: ComponentType[] = ["database", "object_store", "search_index"];
const DEFAULT_SERVED: Record<TestCase["load"]["operations"][number]["kind"], ComponentType[]> = {
  read: ["cache", ...STORES],
  write: ["database", "object_store"],
};

const NAME: Record<ComponentType, string> = {
  client: "client",
  load_balancer: "load balancer",
  app_server: "app server",
  cache: "cache",
  database: "database",
  queue: "queue",
  llm_call: "LLM call",
  cdn: "CDN",
  object_store: "object store",
  search_index: "search index",
  api_gateway: "API gateway",
  worker: "worker",
  rate_limiter: "rate limiter",
};

const a = (name: string) => `${/^[aeiouAEIOU]/.test(name) || /^(LLM|API)/.test(name) ? "an" : "a"} ${name}`;
const orList = (types: ComponentType[]) => {
  const names = types.map((t) => NAME[t]);
  return names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
};

const CONSUMERS: ComponentType[] = ["worker", "app_server"];
const takes = (t: ComponentType) => (t === "cache" || STORES.includes(t) ? `writes to the ${NAME[t]}` : `calls the ${NAME[t]}`);

export function unservedOps(graph: DesignGraph, tc: TestCase): Unserved[] {
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const profile = new Map(graph.nodes.map((n) => [n.id, n.profile]));
  // The same arrows the model keeps (src/sim/model.ts): known ends, no self-loops, none into a client.
  const edges = graph.edges.filter((e) => type.has(e.from) && type.has(e.to) && e.from !== e.to && type.get(e.to) !== "client");
  const clients = graph.nodes.filter((n) => n.type === "client").map((n) => n.id);
  const out: Unserved[] = [];
  for (const o of tc.load.operations) {
    // A limiter checking its counters serves nobody, so that arrow takes a request nowhere.
    const drawn = edges.filter((e) => !e.ops || e.ops.includes(o.name));
    const checks = counterChecks(drawn, (id) => type.get(id));
    const mine = drawn.filter((e) => !checks.has(e.id));
    const waited = mine.filter((e) => !e.async && type.get(e.from) !== "queue");
    const next = (id: string, on = mine) => on.filter((e) => e.from === id);
    const reachFrom = (starts: string[], on = mine) => {
      const seen = new Set<string>(starts);
      const order = [...starts];
      for (let i = 0; i < order.length; i++) for (const e of next(order[i], on)) if (!seen.has(e.to)) { seen.add(e.to); order.push(e.to); }
      return order;
    };
    const firstHops = clients.flatMap((c) => next(c).map((e) => e.to));
    if (firstHops.length === 0) {
      out.push({ op: o.name, stoppedAt: clients[0] ?? null, reason: clients.length ? `nothing carries ${o.name} requests from a client; draw an arrow from the client` : `there is no client to send ${o.name} requests; add a client` });
      continue;
    }
    const servedBy = o.servedBy ?? DEFAULT_SERVED[o.kind];
    const cacheIsSource = o.servedBy !== undefined && servedBy.includes("cache") && !servedBy.some((t) => STORES.includes(t));
    const hasStore = (ids: string[]) => ids.some((id) => STORES.includes(type.get(id)!));
    // A cache is backed when a store sits behind it: on its own arrows, or on a cache-aside arrow
    // that runs when the call into this cache misses.
    const backed = (cache: string, on: typeof mine) =>
      hasStore(reachFrom([cache], on)) ||
      on.some((into) => into.to === cache && on.some((e) => e.missOf === into.id && hasStore(reachFrom([e.to], on))));
    const reached = reachFrom(firstHops);
    // Read on this operation's own arrows: one operation's worker does not excuse another's queue.
    const queues = reached.filter((id) => type.get(id) === "queue");
    const direct = queues.flatMap((q) => next(q).filter((e) => !CONSUMERS.includes(type.get(e.to)!)))[0];
    if (direct) {
      out.push({ op: o.name, stoppedAt: direct.from, reason: `a queue only holds messages; draw the worker that takes them and ${takes(type.get(direct.to)!)}` });
      continue;
    }
    const serves = (id: string, on = mine) => {
      const t = type.get(id)!;
      if (!servedBy.includes(t) || ROLE[t] === "forwarder") return false;
      if (o.profiles && !o.profiles.includes(profile.get(id)!)) return false;
      return t !== "cache" || cacheIsSource || backed(id, on);
    };
    const server = reached.find((id) => serves(id));
    if (server) {
      const inTime = reachFrom(clients.flatMap((c) => next(c, waited).map((e) => e.to)), waited);
      if (o.kind === "read" && !inTime.some((id) => serves(id, waited))) {
        const queue = inTime.find((id) => type.get(id) === "queue");
        const left = reached.find((id) => next(id).some((e) => e.async)) ?? server;
        const why = queue ? "a queue replies before anything is read" : "nobody waits for an async arrow";
        out.push({ op: o.name, stoppedAt: queue ?? left, reason: `${why}, so ${o.name} comes back empty; read from the ${NAME[type.get(server)!]} on an arrow the caller waits for` });
        continue;
      }
      const untaken = queues.find((q) => next(q).length === 0);
      if (untaken) out.push({ op: o.name, stoppedAt: untaken, reason: `nothing takes ${o.name} messages off the queue; draw the worker that does` });
      continue;
    }
    // Where it stopped: the first dead end in breadth-first order, or the last node reached on a cycle.
    const stoppedAt = reached.find((id) => next(id).every((e) => e.to === id)) ?? reached[reached.length - 1];
    const t = type.get(stoppedAt)!;
    const stores = servedBy.filter((s) => ROLE[s] !== "forwarder" && ROLE[s] !== "compute");
    const want = orList(stores.length ? stores : servedBy.filter((s) => ROLE[s] === "compute"));
    const wrongProfile = reached.find((id) => o.profiles && servedBy.includes(type.get(id)!) && ROLE[type.get(id)!] !== "forwarder" && !o.profiles.includes(profile.get(id)!));
    if (wrongProfile) {
      const names = o.profiles!.length <= 1 ? o.profiles!.join("") : `${o.profiles!.slice(0, -1).join(", ")} or ${o.profiles!.at(-1)}`;
      out.push({ op: o.name, stoppedAt: wrongProfile, reason: `${profile.get(wrongProfile)} cannot answer ${o.name} well enough; send it to ${names}` });
      continue;
    }
    const reason =
      ROLE[t] === "forwarder"
        ? stores.length
          ? `nothing behind it can serve ${o.name}; ${a(NAME[t])} only passes requests on. Add an app server and a ${want} behind it`
          : `nothing behind it can serve ${o.name}; ${a(NAME[t])} only passes requests on. Add ${a(want)} behind it`
        : ROLE[t] === "compute"
          ? `${a(NAME[t])} runs code but keeps no data; add a ${want} behind it`
          : ROLE[t] === "buffer"
            ? `a queue only holds messages; add a worker that takes them and calls a ${want}`
            : t === "cache"
              ? `a cache only holds copies, and no store sits behind it; add a ${orList(STORES.filter((s) => servedBy.includes(s)).length ? STORES.filter((s) => servedBy.includes(s)) : ["database"])} behind it`
              : `${a(NAME[t])} cannot serve ${o.name}; it needs a ${want}`;
    out.push({ op: o.name, stoppedAt, reason });
  }
  return out;
}

// Components with no arrows take no part in a run; say so by name rather than leave them silent.
export function idleNodes(graph: DesignGraph): string[] {
  return graph.nodes.filter((n) => !graph.edges.some((e) => e.from === n.id || e.to === n.id)).map((n) => n.id);
}

export const UNSERVED_PREFIXES = ["no route:", "unserved:"] as const;
export const isUnservedWarning = (w: string) => UNSERVED_PREFIXES.some((p) => w.startsWith(p));

export function failUnrouted(graph: DesignGraph, tc: TestCase, r: SimResult): SimResult {
  const idle = idleNodes(graph).map((id) => `unconnected: ${id} has no arrows, so no request reaches it`);
  const unserved = unservedOps(graph, tc);
  if (unserved.length === 0) return idle.length ? { ...r, warnings: [...r.warnings, ...idle] } : r;
  const bad = unserved.map((u) => u.op);
  const ops = { ...r.ops };
  for (const op of bad) if (ops[op]) ops[op] = { ...ops[op], errorRate: 1, throughputRps: 0 };
  const errorShare = tc.load.operations.reduce((s, o) => s + o.share * (bad.includes(o.name) ? 1 : (ops[o.name]?.errorRate ?? 0)), 0);
  const invariants = evaluateInvariants(tc, ops, r.monthlyCostUsd, r.queueLagMs, r.opLagMs).map((res, i) => {
    const inv = tc.invariants[i];
    if (inv.kind === "p99_below" && (inv.op ? bad.includes(inv.op) : true)) return { ...res, pass: false, label: `${res.label}: no requests got through` };
    if (inv.kind === "error_rate_below") return { ...res, actual: Math.round(errorShare * 1e6) / 1e6, pass: errorShare < inv.max };
    return res;
  });
  const said = unserved.map((u) =>
    u.stoppedAt === null || type(graph, u.stoppedAt) === "client" ? `no route: ${u.reason}` : `unserved: ${u.op} stops at ${u.stoppedAt}: ${u.reason}`,
  );
  const series = r.series && {
    ...r.series,
    windows: r.series.windows.map((w) => {
      const wo = { ...w.ops };
      for (const op of bad) if (wo[op]) wo[op] = { ...wo[op], errorRate: wo[op].count ? 1 : 0 };
      return { ...w, ops: wo };
    }),
  };
  return { ...r, ops, invariants, ...(series ? { series } : {}), warnings: [...r.warnings, ...said, ...idle] };
}

const type = (g: DesignGraph, id: string) => g.nodes.find((n) => n.id === id)?.type;
