// Which approach a design takes (breadth.md section 3.3, step 1). The graph is normalised first, so
// labels and node ids never matter, then described as `category:thing` tags from its structure and its
// simulator result. The first approach or wrong design whose predicate holds wins, most specific first.
// Pure: no simulator calls here (src/problems/feedback.ts runs it).
import { COUNTS_CASE, type ComponentType, type DataModel, type DesignGraph, type Problem, type SimResult, type Tag } from "@/src/contracts";
import { getProfile } from "@/src/sim";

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

// A machine with this many workers is a big one: "scale up" rather than out.
export const BIG_MACHINE = 16;

const total = (g: DesignGraph, t: ComponentType, k: string) => g.nodes.filter((n) => n.type === t).reduce((s, n) => s + (n.params[k] ?? 1), 0);
// The slowest model call's mean time, from its param or its catalogue profile.
const slowestLlmMs = (g: DesignGraph) =>
  Math.max(0, ...g.nodes.filter((n) => n.type === "llm_call").map((n) => n.params.serviceMs ?? getProfile(n.type, n.profile).readMs.typical));

export type OpKinds = ReadonlyMap<string, "read" | "write">;
// Operation kinds from a problem's test cases, so fan-out can be told apart by direction.
export const opKinds = (p: Pick<Problem, "testCases">): OpKinds => new Map(p.testCases.flatMap((t) => t.load.operations.map((o) => [o.name, o.kind] as const)));

// `baseline` is the problem's start design: with it, `tier:scale-out`, `lb:scale-out`, `cache:scale-out`, `llm:faster` and
// `llm:more-concurrency` compare against it; without one, the first two mean more than one instance
// and the last two never apply. `ops` gives each operation's kind for the fan-out tags.
export function structureTags(graph: DesignGraph, baseline?: DesignGraph, ops: OpKinds = new Map()): Tag[] {
  const tags = new Set<Tag>();
  const node = new Map(graph.nodes.map((n) => [n.id, n]));
  const has = (t: ComponentType) => graph.nodes.some((n) => n.type === t);
  const edgeById = new Map(graph.edges.map((e) => [e.id, e]));
  for (const e of graph.edges) {
    const target = e.missOf ? node.get(edgeById.get(e.missOf)?.to ?? "") : undefined;
    if (target?.type === "cache") tags.add("cache:aside");
    if (node.get(e.from)?.type === "cache") tags.add("cache:read-through");
    if (node.get(e.to)?.type === "queue") tags.add("write:async-queue"); // a queue replies once the message is stored
    if (e.fanout > 1) {
      // An edge with no ops list carries every operation.
      const kinds = new Set(e.ops ? e.ops.map((o) => ops.get(o)) : ops.values());
      if (kinds.has("read")) tags.add("fanout:on-read");
      if (kinds.has("write")) tags.add("fanout:on-write");
    }
  }
  // Two calls from one node in the same order group, for the same operation, run side by side.
  const opNames = ops.size ? [...ops.keys()] : [""];
  const sync = graph.edges.filter((e) => !e.async && !e.missOf && node.get(e.from)?.type !== "client");
  const parallel = sync.some((a) => sync.some((b) => a !== b && a.from === b.from && a.order === b.order && opNames.some((o) => (!a.ops || a.ops.includes(o)) && (!b.ops || b.ops.includes(o)))));
  if (parallel) tags.add("calls:parallel");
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
  if (has("app_server") && total(graph, "app_server", "instances") === 1) tags.add("tier:single");
  if (graph.nodes.some((n) => n.type === "app_server" && (n.params.concurrency ?? 1) >= BIG_MACHINE)) tags.add("tier:scale-up");
  const caches = total(graph, "cache", "instances");
  if (has("cache") && (baseline ? caches > total(baseline, "cache", "instances") : caches > 1)) tags.add("cache:scale-out");
  const lbs = total(graph, "load_balancer", "instances");
  if (has("load_balancer") && (baseline ? lbs > total(baseline, "load_balancer", "instances") : lbs > 1)) tags.add("lb:scale-out");
  if (baseline && has("llm_call")) {
    if (slowestLlmMs(graph) < slowestLlmMs(baseline)) tags.add("llm:faster");
    if (total(graph, "llm_call", "concurrency") > total(baseline, "llm_call", "concurrency")) tags.add("llm:more-concurrency");
  }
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
export function classify(problem: Pick<Problem, "approaches" | "wrong" | "start" | "testCases">, graph: DesignGraph, results: SimResult[]): { tags: Tag[]; match: Match } {
  const tags = [...new Set([...structureTags(graph, problem.start, opKinds(problem)), ...results.flatMap((r) => resultTags(graph, r))])].sort();
  return { tags, match: pick(tags, problem.approaches, problem.wrong) };
}

// Data models (count problems): the store kinds used, whether there is more than one store, and how
// each relationship is stored, e.g. `rel:works_at.reference`. Ids are the domain's, which every
// learner's model shares, so these are as stable as graph tags.
export function modelTags(model: DataModel): Tag[] {
  const tags = new Set<Tag>(model.stores.map((s) => `store:${s.kind}`));
  if (model.stores.length > 1) tags.add("stores:many");
  for (const r of model.relationships) tags.add(`rel:${r.id}.${r.storage}`);
  return [...tags].sort();
}

// `failed` lists the count checks the model fails, as `fails:counts.<check id>`.
export function classifyModel(problem: Pick<Problem, "approaches" | "wrong">, model: DataModel, failed: string[]): { tags: Tag[]; match: Match } {
  const tags = [...modelTags(model), ...failed.map((id) => `fails:${COUNTS_CASE}.${id}`)].sort();
  return { tags, match: pick(tags, problem.approaches, problem.wrong) };
}
