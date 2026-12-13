// GH-119: hit rates and service times come from the work, not from what the learner types. Every board
// goes through `withWork` before it is run, marked or submitted; a probe, a lab run or a test that sets
// a rate does so on the graph that comes out, so those still hold. Pure, so it runs under plain vitest.
import type { ComponentType, DesignGraph, GraphNode, TestCase, Work } from "@/src/contracts";
import { lruHitRate } from "@/src/labs/che";

export type CacheTraffic = { keyspace: number; skew: number };
export type WorkContext = {
  work?: Work;
  cases: readonly TestCase[];
  start?: DesignGraph; // the design the board began from: its own service times stand
  traffic?: CacheTraffic; // what the cache lab replays, where the board has one
};
export type Hit = { rate: number; why: string; measured?: true }; // measured: the cache's size or a lab run moved it

const isCacheLike = (t: ComponentType | undefined): t is "cache" | "cdn" => t === "cache" || t === "cdn";
const tidy = (r: number) => Math.round(r * 10_000) / 10_000;

// The most any cache of this size can answer: the share of reads that go to its `keys` most read keys.
const shares = new Map<string, number>();
export function hitCeiling({ keyspace, skew }: CacheTraffic, keys: number): number {
  const id = `${keyspace}:${skew}:${keys}`;
  const known = shares.get(id);
  if (known !== undefined) return known;
  let [held, all] = [0, 0];
  for (let i = 1; i <= keyspace; i++) {
    const w = i ** -skew;
    all += w;
    if (i <= keys) held += w;
  }
  // A lab run is a sample, so it may land a hair above the exact share.
  const out = Math.min(1, held / all + 0.01);
  shares.set(id, out);
  return out;
}

type Seen = { cdn: boolean; cache: boolean };
// For one read op, what each box has in front of it on the way from the client. A box a miss leads to
// is behind the cache that missed, whether the arrow leaves that cache or the caller (cache-aside).
function inFront(g: DesignGraph, op: string): Map<string, Seen[]> {
  const typeOf = new Map(g.nodes.map((n) => [n.id, n.type]));
  const edgeOf = new Map(g.edges.map((e) => [e.id, e]));
  const out = new Map<string, Seen[]>();
  const past = (seen: Seen, id: string | undefined): Seen => {
    const t = id === undefined ? undefined : typeOf.get(id);
    return isCacheLike(t) ? { ...seen, [t]: true } : seen;
  };
  const missed = (seen: Seen, missOf: string | undefined): Seen => {
    let s = seen;
    const done = new Set<string>();
    for (let e = missOf ? edgeOf.get(missOf) : undefined; e && !done.has(e.id); e = e.missOf ? edgeOf.get(e.missOf) : undefined) {
      done.add(e.id);
      s = past(s, e.to);
    }
    return s;
  };
  const visit = (id: string, seen: Seen): void => {
    const had = out.get(id) ?? [];
    if (had.some((s) => s.cdn === seen.cdn && s.cache === seen.cache)) return;
    out.set(id, [...had, seen]);
    const next = past(seen, id);
    for (const e of g.edges) if (e.from === id && (!e.ops || e.ops.includes(op))) visit(e.to, missed(next, e.missOf));
  };
  for (const n of g.nodes) if (n.type === "client") visit(n.id, { cdn: false, cache: false });
  return out;
}

// The rate each cache and CDN on the board gets, and why. A box no read reaches is left out.
export function hitsOf(graph: DesignGraph, { work, cases, traffic }: WorkContext): Map<string, Hit> {
  const out = new Map<string, Hit>();
  if (!work || !graph.nodes.some((n) => isCacheLike(n.type))) return out;
  const reads = new Map<string, number>();
  for (const tc of cases) for (const o of tc.load.operations) if (o.kind === "read" && !reads.has(o.name)) reads.set(o.name, o.share);
  const got = new Map<string, (Hit & { share: number; first: boolean })[]>();
  for (const [op, share] of reads) {
    const says = work.hits[op];
    for (const [id, ways] of inFront(graph, op)) {
      const type = graph.nodes.find((n) => n.id === id)?.type;
      if (!isCacheLike(type)) continue;
      const each = ways.map((seen): Hit => {
        if (!says) return { rate: 0, why: "Nothing this work reads can be kept here" };
        if (type === "cdn" && says.cdn === undefined) return { rate: 0, why: "The edge cannot answer these reads" };
        if (!seen.cdn && !seen.cache) return { rate: type === "cdn" ? says.cdn! : says.cache, why: says.why };
        if (type === "cache" && !seen.cache && says.behindCdn !== undefined) return { rate: says.behindCdn, why: says.why };
        return { rate: Math.min(says.again, type === "cdn" ? says.cdn! : says.cache), why: "The cache in front has already answered most repeats" };
      });
      // Reached two ways, it counts as the worse: a second way in never earns a better rate.
      const worst = each.reduce((a, b) => (b.rate < a.rate ? b : a));
      got.set(id, [...(got.get(id) ?? []), { ...worst, share, first: ways.every((w) => !w.cdn && !w.cache) }]);
    }
  }
  for (const [id, hits] of got) {
    const node = graph.nodes.find((n) => n.id === id)!;
    const all = hits.reduce((a, h) => a + h.share, 0);
    const main = hits.reduce((a, b) => (b.share > a.share ? b : a));
    const rate = all > 0 ? tidy(hits.reduce((a, h) => a + h.rate * h.share, 0) / all) : main.rate;
    const stated = { rate, why: main.why };
    // Behind another cache the lab's stream is not what arrives, so only the first one can be measured.
    out.set(id, hits.every((h) => h.first) ? earned(node, stated, traffic) : stated);
  }
  return out;
}

// A cache the learner gave a size, where the lab knows the keys: the rate the lab measured for it, else
// what an LRU cache of that size answers, up to the stated rate. So a bigger one can earn more.
function earned(node: GraphNode, stated: Hit, traffic?: CacheTraffic): Hit {
  const { capacityKeys, hitRate } = node.params;
  if (node.type !== "cache" || !traffic || capacityKeys === undefined) return stated;
  // A lab run may have used a better policy than LRU, so only the best possible holds it back.
  const rate = tidy(hitRate !== undefined ? Math.min(hitRate, hitCeiling(traffic, capacityKeys)) : Math.min(stated.rate, lruHitRate(traffic, capacityKeys)));
  return rate === stated.rate ? stated : { rate, why: `It holds ${capacityKeys.toLocaleString("en-GB")} of ${traffic.keyspace.toLocaleString("en-GB")} keys`, measured: true };
}

// Whether the box's profile sets its service time. Only a generic box has none, so only there it is typed.
export const serviceLocked = (node: Pick<GraphNode, "type" | "profile">) => node.type !== "client" && node.profile !== "generic";

// A named profile's service time: the start design's own for the same box, else what the work states,
// else none, which leaves the catalogue's.
function serviceOf(node: GraphNode, { work, start }: WorkContext): number | undefined {
  const was = start?.nodes.find((n) => n.id === node.id && n.type === node.type && n.profile === node.profile);
  return was?.params.serviceMs ?? work?.service.find((s) => s.type === node.type && s.profile === node.profile)?.ms;
}

// Every cache and CDN at the rate the work gives it; one no read reaches has none to set.
function withHits(graph: DesignGraph, ctx: WorkContext): DesignGraph {
  const hits = hitsOf(graph, ctx);
  return {
    ...graph,
    nodes: graph.nodes.map((n) => {
      if (!isCacheLike(n.type)) return n;
      const { hitRate: _typed, ...params } = n.params;
      void _typed;
      const hit = hits.get(n.id);
      return { ...n, params: hit ? { ...params, hitRate: hit.rate } : params };
    }),
  };
}

// The board as it runs: hit rates from the work, and a named profile's service time from the start
// design, the work or the catalogue. With no stated work, a hit rate is the catalogue's too.
export function withWork(graph: DesignGraph, ctx: WorkContext): DesignGraph {
  const g = withHits(graph, ctx);
  return {
    ...g,
    nodes: g.nodes.map((n) => {
      if (!serviceLocked(n)) return n;
      const { serviceMs: _typed, ...params } = n.params;
      void _typed;
      const ms = serviceOf(n, ctx);
      return { ...n, params: ms === undefined ? params : { ...params, serviceMs: ms } };
    }),
  };
}

// What the settings panel says under a hit rate nobody can type.
export const hitLine = (hit: Hit): string => `${hit.why}: about ${Math.round(hit.rate * 100)}% of reads hit.`;
