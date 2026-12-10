// Which approach a design takes (breadth.md section 3.3, step 1). The graph is normalised first, so
// labels and node ids never matter, then described as `category:thing` tags from its structure and its
// simulator result. The first approach or wrong design whose predicate holds wins, most specific first.
// Pure: no simulator calls here (src/problems/feedback.ts runs it).
import type { ComponentType, DesignGraph, Problem, SimResult, Tag } from "@/src/contracts";

// Above this a node is treated as saturated: a queueing tier this busy has a tail that grows without
// limit as load creeps up, so the label holds just below 100%.
export const SATURATED = 0.95;
// Queue lag above a second is "high": most read-your-own-write expectations are tighter than that.
export const HIGH_LAG_MS = 1000;

export type NormalNode = { type: ComponentType; params: Record<string, number> };
export type NormalEdge = { from: ComponentType; to: ComponentType; async: boolean; missOf: boolean; ops: string[] | null; fanout: number };
export type NormalGraph = { nodes: NormalNode[]; edges: NormalEdge[] };

const key = (x: unknown) => JSON.stringify(x);
const byKey = <T>(xs: T[]) => [...xs].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

// Types, params and edge flags only, sorted: two boards that differ only in ids or labels are equal.
export function normalise(graph: DesignGraph): NormalGraph {
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const nodes = graph.nodes.map((n) => ({ type: n.type, params: Object.fromEntries(Object.entries(n.params).sort(([a], [b]) => (a < b ? -1 : 1))) }));
  const edges = graph.edges
    .filter((e) => type.has(e.from) && type.has(e.to))
    .map((e) => ({ from: type.get(e.from)!, to: type.get(e.to)!, async: e.async, missOf: !!e.missOf, ops: e.ops ? [...e.ops].sort() : null, fanout: e.fanout }));
  return { nodes: byKey(nodes), edges: byKey(edges) };
}

// App-tier capacity as instances times concurrency, summed: "scale out" means this went up.
const tierSize = (g: DesignGraph) =>
  g.nodes.filter((n) => n.type === "app_server").reduce((s, n) => s + (n.params.instances ?? 1) * (n.params.concurrency ?? 1), 0);

// `baseline` is the problem's start design: with it, `tier:scale-out` means the app tier grew from it;
// without one, any app server with more than one instance counts.
export function structureTags(graph: DesignGraph, baseline?: DesignGraph): Tag[] {
  const tags = new Set<Tag>();
  const node = new Map(graph.nodes.map((n) => [n.id, n]));
  const has = (t: ComponentType) => graph.nodes.some((n) => n.type === t);
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  for (const e of graph.edges) {
    const target = e.missOf ? node.get(edgeById.get(e.missOf)?.to ?? "") : undefined;
    if (target?.type === "cache") tags.add("cache:aside");
    if (node.get(e.from)?.type === "cache") tags.add("cache:read-through");
    if (node.get(e.to)?.type === "queue") tags.add("write:async-queue"); // a queue replies once the message is stored
  }
  if (has("cache")) tags.add("cache:any");
  if (has("cdn")) tags.add("cache:cdn");
  for (const n of graph.nodes) {
    if (n.type === "database" && (n.params.replicas ?? 1) > 1) tags.add("db:replicas");
    if (n.type === "database" && (n.params.shards ?? 1) > 1) tags.add("db:sharded");
    if ((n.type === "app_server" || n.type === "worker") && n.params.maxQueue !== undefined) tags.add("guard:bounded-queue");
  }
  if (has("rate_limiter")) tags.add("guard:rate-limiter");
  if (has("worker")) tags.add("tier:workers");
  const size = tierSize(graph);
  if (baseline ? size > tierSize(baseline) : graph.nodes.some((n) => n.type === "app_server" && (n.params.instances ?? 1) > 1)) tags.add("tier:scale-out");
  return [...tags].sort();
}

export function resultTags(graph: DesignGraph, result: SimResult): Tag[] {
  const tags = new Set<Tag>();
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]));
  for (const n of result.nodes) {
    const t = type.get(n.id);
    if (!t) continue;
    if (n.bottleneck) tags.add(`bottleneck:${t}`);
    if (n.utilisation >= SATURATED) tags.add(`saturated:${t}`);
  }
  // Named with the test case, since two cases often share an invariant id ("errors").
  for (const i of result.invariants) if (!i.pass) tags.add(`fails:${result.testCaseId}.${i.id}`);
  if (result.warnings.some((w) => w.startsWith("rate limited:"))) tags.add("errors:429");
  if ((result.queueLagMs?.p99Ms ?? 0) > HIGH_LAG_MS) tags.add("lag:high");
  return [...tags].sort();
}

export type Candidate = { id: string; matches: Tag[]; unless: Tag[] };
export type Match = { kind: "approach" | "wrong" | "other"; id: string };
export const OTHER: Match = { kind: "other", id: "approach:other" };

export const holds = (tags: ReadonlySet<string>, c: { matches: Tag[]; unless: Tag[] }) => c.matches.every((t) => tags.has(t)) && !c.unless.some((t) => tags.has(t));

// Most specific first (more tags in the predicate); a tie keeps the file's order, approaches before
// wrong designs.
export function pick(tags: Tag[], approaches: Candidate[], wrong: Candidate[]): Match {
  const set = new Set(tags);
  const all = [...approaches.map((c, i) => ({ c, kind: "approach" as const, i })), ...wrong.map((c, i) => ({ c, kind: "wrong" as const, i: approaches.length + i }))];
  all.sort((a, b) => b.c.matches.length + b.c.unless.length - (a.c.matches.length + a.c.unless.length) || a.i - b.i);
  const hit = all.find(({ c }) => holds(set, c));
  return hit ? { kind: hit.kind, id: hit.c.id } : OTHER;
}

// `results` holds one run per test case; result tags from every case are pooled, so a design that only
// breaks under the burst still reads as saturated.
export function classify(problem: Pick<Problem, "approaches" | "wrong" | "start">, graph: DesignGraph, results: SimResult[]): { tags: Tag[]; match: Match } {
  const tags = [...new Set([...structureTags(graph, problem.start), ...results.flatMap((r) => resultTags(graph, r))])].sort();
  return { tags, match: pick(tags, problem.approaches, problem.wrong) };
}
