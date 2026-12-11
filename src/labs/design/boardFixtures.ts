// A self-labelling test set for reading boards (diagram-to-sim research, 12 Dec 2026): draw each
// reference design as the whiteboard would, break it the way learners do, and keep the design it was
// meant to be. Scoring a converter against these gives node and edge precision and recall without
// hand-labelling. Pure: it reads nothing and changes neither the default conversion nor graphHash.
import type { CanvasElement } from "@/src/whiteboard/types";
import type { ComponentType, DesignGraph, GraphEdge, GraphNode } from "@/src/contracts";
import { graphToElements } from "@/src/whiteboard/palette";
import { hash32 } from "@/src/sim/rng";

export const MUTATIONS = ["none", "stripSdm", "arrowOff", "arrowLabel", "count", "reversed", "returnArrow"] as const;
export type Mutation = (typeof MUTATIONS)[number];
export const MUTATION_SAYS: Record<Mutation, string> = {
  none: "drawn from the palette, untouched",
  stripSdm: "one component is a plain box with its label kept (a rectangle labelled Redis)",
  arrowOff: "one arrow's end pulled 10 px off its box, so it is not bound",
  arrowLabel: 'one arrow labelled "reads": it carries the read operations only',
  count: 'one box labelled "x3": three instances, replicas or partitions',
  reversed: "one arrow into a store drawn the wrong way round (database to app)",
  returnArrow: "one call drawn twice, there and back (request and response)",
};

// Stores answer; compute calls. An arrow from a store to compute is either a reply or reversed.
export const STORES: ReadonlySet<ComponentType> = new Set(["database", "cache", "object_store", "search_index"]);
const COMPUTE: ReadonlySet<ComponentType> = new Set(["app_server", "worker", "api_gateway", "load_balancer"]);

export type Source = { id: string; graph: DesignGraph; ops: { name: string; kind: "read" | "write" }[] };
// ops: the source's operations, for readers that map "reads" to operation names. nodeOf: each
// component's main element id to its node id, so a reader that names a box by its element id still
// scores against the intended node.
export type Fixture = { id: string; source: string; mutation: Mutation; target?: string; elements: CanvasElement[]; intended: DesignGraph; ops: Source["ops"]; nodeOf: Record<string, string> };

type El = CanvasElement & { text?: string; x?: number; y?: number; width?: number; height?: number; points?: number[][]; label?: { text: string }; start?: { id: string }; end?: { id: string } };

// Skeletons to scene elements, as Excalidraw's converter makes them: a label becomes bound text, and
// an arrow's start and end become bindings.
export function drawBoard(graph: DesignGraph): El[] {
  const out: El[] = [];
  for (const s of graphToElements(graph, { labels: true }) as unknown as El[]) {
    const { label, start, end, ...rest } = s;
    const el: El = { ...rest };
    if (s.type === "arrow") {
      el.startBinding = start ? { elementId: start.id } : null;
      el.endBinding = end ? { elementId: end.id } : null;
    }
    out.push(el);
    if (label?.text) out.push({ id: `${s.id}_label`, type: "text", containerId: s.id, text: label.text });
  }
  return out;
}

// The param a count on a label means for each type; types with none are not counted.
const COUNT_PARAM: Partial<Record<ComponentType, string>> = { app_server: "instances", worker: "instances", load_balancer: "instances", cache: "instances", database: "replicas", queue: "partitions", search_index: "shards" };

const pick = <T>(xs: readonly T[], key: string): T | undefined => (xs.length ? xs[hash32(key) % xs.length] : undefined);
const mainOf = (els: El[], nodeId: string) => els.find((e) => (e.customData?.sdm as { id?: string } | undefined)?.id === nodeId && e.type !== "arrow");
const arrowOf = (els: El[], edgeId: string) => els.find((e) => e.type === "arrow" && (e.customData?.sdm as { id?: string } | undefined)?.id === edgeId);

export function mutate(src: Source, mutation: Mutation): Fixture | null {
  const g = src.graph;
  const els = drawBoard(g);
  const nodeOf = Object.fromEntries(g.nodes.map((n) => [mainOf(els, n.id)?.id ?? n.id, n.id]));
  const base = { id: `${src.id}:${mutation}`, source: src.id, mutation, ops: src.ops, nodeOf };
  if (mutation === "none") return { ...base, elements: els, intended: g };

  if (mutation === "stripSdm") {
    const n = pick(g.nodes.filter((x) => x.type !== "client"), base.id);
    const el = n && mainOf(els, n.id);
    if (!n || !el) return null;
    const { sdm: _sdm, ...custom } = el.customData ?? {};
    el.customData = custom;
    return { ...base, target: n.id, elements: els, intended: g };
  }

  if (mutation === "arrowOff") {
    const e = pick(g.edges, base.id);
    const el = e && arrowOf(els, e.id);
    if (!e || !el) return null;
    // 10 px short of the box: the end point moves and the binding goes, as a near miss on the canvas does.
    el.endBinding = null;
    if (el.points?.length) {
      const last = el.points[el.points.length - 1];
      el.points = [...el.points.slice(0, -1), [last[0] - 10, last[1]]];
    } else if (el.width !== undefined) el.width = Math.max(1, el.width - 10);
    return { ...base, target: e.id, elements: els, intended: g };
  }

  if (mutation === "arrowLabel") {
    const reads = src.ops.filter((o) => o.kind === "read").map((o) => o.name);
    if (!reads.length || reads.length === src.ops.length) return null; // "reads" only means something beside writes
    const e = pick(g.edges.filter((x) => !x.ops && !x.async && x.from !== x.to), base.id);
    const el = e && arrowOf(els, e.id);
    if (!e || !el) return null;
    els.push({ id: `${el.id}_label`, type: "text", containerId: el.id, text: "reads" });
    const intended: DesignGraph = { ...g, edges: g.edges.map((x): GraphEdge => (x.id === e.id ? { ...x, ops: reads } : x)) };
    return { ...base, target: e.id, elements: els, intended };
  }

  if (mutation === "reversed" || mutation === "returnArrow") {
    const type = new Map(g.nodes.map((x) => [x.id, x.type]));
    const into = (id: string) => g.edges.filter((x) => x.to === id).length;
    const fits = g.edges.filter((x) => COMPUTE.has(type.get(x.from)!) && STORES.has(type.get(x.to)!) && (mutation === "returnArrow" || into(x.to) === 1) && !g.edges.some((y) => y.from === x.to && y.to === x.from));
    const e = pick(fits, base.id);
    const el = e && arrowOf(els, e.id);
    if (!e || !el) return null;
    if (mutation === "reversed") {
      const { startBinding, endBinding } = el;
      el.startBinding = endBinding ?? null;
      el.endBinding = startBinding ?? null;
    } else {
      els.push({ id: `${el.id}_back`, type: "arrow", startBinding: el.endBinding ?? null, endBinding: el.startBinding ?? null, customData: {} });
    }
    return { ...base, target: e.id, elements: els, intended: g };
  }

  // count
  const n = pick(g.nodes.filter((x) => COUNT_PARAM[x.type]), base.id);
  const el = n && mainOf(els, n.id);
  if (!n || !el) return null;
  const param = COUNT_PARAM[n.type]!;
  const k = n.params[param] === 3 ? 4 : 3;
  const label = els.find((x) => x.type === "text" && x.containerId === el.id);
  if (label) label.text = `${label.text} x${k}`;
  else els.push({ id: `${el.id}_label`, type: "text", containerId: el.id, text: `x${k}` });
  const intended: DesignGraph = { ...g, nodes: g.nodes.map((x): GraphNode => (x.id === n.id ? { ...x, params: { ...x.params, [param]: k } } : x)) };
  return { ...base, target: n.id, elements: els, intended };
}

export function fixtureSet(sources: readonly Source[]): Fixture[] {
  return sources.flatMap((s) => MUTATIONS.map((m) => mutate(s, m)).filter((f): f is Fixture => f !== null));
}

// ---- scoring ---------------------------------------------------------------------------------------

export type Count = { tp: number; fp: number; fn: number };
export type Score = { nodes: Count; edges: Count; nodeAttrs: Count; edgeAttrs: Count };

const COUNTS = ["instances", "replicas", "shards", "partitions"];
// Identity: a node by id and type, an edge by its ends. Attributes add what a learner writes on the
// board: counts on nodes, and operations and async on edges.
const nodeKey = (n: GraphNode) => `${n.id}:${n.type}`;
const nodeAttrKey = (n: GraphNode) => `${nodeKey(n)}:${COUNTS.map((k) => n.params[k] ?? "-").join(",")}`;
const edgeKey = (e: GraphEdge) => `${e.from}>${e.to}`;
const edgeAttrKey = (e: GraphEdge) => `${edgeKey(e)}:${e.ops ? [...e.ops].sort().join("+") : "*"}:${e.async ? "async" : "sync"}`;

function compare(want: string[], got: string[]): Count {
  const left = new Map<string, number>();
  for (const k of want) left.set(k, (left.get(k) ?? 0) + 1);
  let tp = 0;
  for (const k of got) {
    const n = left.get(k) ?? 0;
    if (n > 0) {
      tp++;
      left.set(k, n - 1);
    }
  }
  return { tp, fp: got.length - tp, fn: want.length - tp };
}

// Ids a reader gave from element ids are mapped back to the intended node ids first.
export function renameNodes(g: DesignGraph, nodeOf: Record<string, string>): DesignGraph {
  const r = (id: string) => nodeOf[id] ?? id;
  return { ...g, nodes: g.nodes.map((n) => ({ ...n, id: r(n.id) })), edges: g.edges.map((e) => ({ ...e, from: r(e.from), to: r(e.to) })) };
}

export function score(intended: DesignGraph, got: DesignGraph): Score {
  return {
    nodes: compare(intended.nodes.map(nodeKey), got.nodes.map(nodeKey)),
    edges: compare(intended.edges.map(edgeKey), got.edges.map(edgeKey)),
    nodeAttrs: compare(intended.nodes.map(nodeAttrKey), got.nodes.map(nodeAttrKey)),
    edgeAttrs: compare(intended.edges.map(edgeAttrKey), got.edges.map(edgeAttrKey)),
  };
}

const add = (a: Count, b: Count): Count => ({ tp: a.tp + b.tp, fp: a.fp + b.fp, fn: a.fn + b.fn });
export const precision = (c: Count) => (c.tp + c.fp ? c.tp / (c.tp + c.fp) : 1);
export const recall = (c: Count) => (c.tp + c.fn ? c.tp / (c.tp + c.fn) : 1);

export type ReportRow = { mutation: Mutation; boards: number } & Record<keyof Score, { precision: number; recall: number }>;

// One row a mutation, summed over every board: the converter's precision and recall on each.
export function report(fixtures: readonly Fixture[], convert: (els: readonly CanvasElement[], f: Fixture) => { graph: DesignGraph }): ReportRow[] {
  return MUTATIONS.flatMap((m) => {
    const set = fixtures.filter((f) => f.mutation === m);
    if (!set.length) return [];
    const zero: Score = { nodes: { tp: 0, fp: 0, fn: 0 }, edges: { tp: 0, fp: 0, fn: 0 }, nodeAttrs: { tp: 0, fp: 0, fn: 0 }, edgeAttrs: { tp: 0, fp: 0, fn: 0 } };
    const sum = set.reduce((acc, f) => {
      const s = score(f.intended, renameNodes(convert(f.elements, f).graph, f.nodeOf));
      return { nodes: add(acc.nodes, s.nodes), edges: add(acc.edges, s.edges), nodeAttrs: add(acc.nodeAttrs, s.nodeAttrs), edgeAttrs: add(acc.edgeAttrs, s.edgeAttrs) };
    }, zero);
    const pr = (c: Count) => ({ precision: precision(c), recall: recall(c) });
    return [{ mutation: m, boards: set.length, nodes: pr(sum.nodes), edges: pr(sum.edges), nodeAttrs: pr(sum.nodeAttrs), edgeAttrs: pr(sum.edgeAttrs) }];
  });
}

export function reportTable(rows: readonly ReportRow[]): string {
  const f = (x: number) => x.toFixed(2);
  const lines = ["| Mutation | Boards | Node P | Node R | Edge P | Edge R | Node+count P | Node+count R | Edge+ops P | Edge+ops R |", "|---|---|---|---|---|---|---|---|---|---|"];
  for (const r of rows) lines.push(`| ${r.mutation} | ${r.boards} | ${f(r.nodes.precision)} | ${f(r.nodes.recall)} | ${f(r.edges.precision)} | ${f(r.edges.recall)} | ${f(r.nodeAttrs.precision)} | ${f(r.nodeAttrs.recall)} | ${f(r.edgeAttrs.precision)} | ${f(r.edgeAttrs.recall)} |`);
  return lines.join("\n");
}
