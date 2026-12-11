// Reading what the learner wrote (GH-94 stage 2). canvasToGraph only trusts customData.sdm; this
// reads the rest of the scene (box labels, arrow labels, near misses) and returns suggestions. A
// suggestion changes nothing until it is accepted: accept() writes it into customData.sdm (or a
// binding), and the ordinary converter reads the result. Default conversion and graphHash are
// untouched. Rules are keyword and geometry rules only, no model.
import type { ComponentType } from "@/src/contracts";
import { isOutline, type El as OutlineEl } from "../outline";
import type { CanvasElement } from "../types";
import { aliasOf } from "./aliases";

export type Op = { name: string; kind: "read" | "write" };

export type Suggestion =
  | { kind: "node"; elementId: string; type: ComponentType; profile: string; label: string; why: string }
  | { kind: "bind"; arrowId: string; end: "start" | "end"; elementId: string; why: string }
  | { kind: "edge"; arrowId: string; patch: { ops?: string[]; async?: boolean; order?: number; missOf?: string }; why: string }
  | { kind: "params"; elementId: string; params: Record<string, number>; why: string }
  | { kind: "flip"; arrowId: string; why: string }
  | { kind: "drop"; arrowId: string; why: string };

export type El = CanvasElement & {
  text?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: number[][];
  groupIds?: readonly string[];
  strokeStyle?: string;
};

type Sdm = Record<string, unknown>;
const sdmOf = (e: El) => e.customData?.sdm as Sdm | undefined;
export const isComponent = (e: El) => {
  const s = sdmOf(e);
  return !!s && typeof s === "object" && "type" in s;
};

// The scene facts every rule reads: live elements, the text bound to each, and which element stands
// for which component (its main shape, or its outline).
export type Scene = {
  live: El[];
  byId: Map<string, El>;
  textOf: Map<string, string>;
  // element id -> the element id of the component it stands for (main shape or outline)
  owner: Map<string, string>;
};

export function scene(elements: readonly CanvasElement[]): Scene {
  const live = (elements as readonly El[]).filter((e) => !e.isDeleted);
  const byId = new Map(live.map((e) => [e.id, e]));
  const textOf = new Map<string, string>();
  for (const e of live) if (e.type === "text" && e.containerId && e.text?.trim()) textOf.set(e.containerId, e.text.trim());
  const owner = new Map<string, string>();
  const groupMain = new Map<string, string>();
  for (const e of live) if (isComponent(e) && e.type !== "arrow") {
    owner.set(e.id, e.id);
    if (e.groupIds?.[0]) groupMain.set(e.groupIds[0], e.id);
  }
  for (const e of live) if (isOutline(e as OutlineEl) && groupMain.has(e.groupIds?.[0] ?? "")) owner.set(e.id, groupMain.get(e.groupIds![0])!);
  return { live, byId, textOf, owner };
}

// ---- rule: plain labelled boxes ---------------------------------------------------------------------

const SHAPES = new Set(["rectangle", "ellipse", "diamond"]);

export function boxRule(s: Scene): Suggestion[] {
  const out: Suggestion[] = [];
  for (const e of s.live) {
    if (!SHAPES.has(e.type) || isComponent(e) || e.customData?.sdmPart || e.customData?.sdmEntity) continue;
    const label = s.textOf.get(e.id);
    const hit = label ? aliasOf(label) : null;
    if (!hit) continue;
    out.push({ kind: "node", elementId: e.id, type: hit.type, profile: hit.profile, label: label!, why: `"${hit.word}" reads as ${hit.type.replaceAll("_", " ")}` });
  }
  return out;
}

// ---- rule: near-miss arrows ------------------------------------------------------------------------

// About the width of a fingertip at the board's usual zoom: close enough that the learner meant it.
export const SNAP_PX = 24;

type Pt = [number, number];
function endsOf(a: El): { start: Pt; end: Pt } | null {
  if (a.x === undefined || a.y === undefined) return null;
  if (a.points?.length) {
    const p0 = a.points[0];
    const pn = a.points[a.points.length - 1];
    return { start: [a.x + p0[0], a.y + p0[1]], end: [a.x + pn[0], a.y + pn[1]] };
  }
  return { start: [a.x, a.y], end: [a.x + (a.width ?? 0), a.y + (a.height ?? 0)] };
}
const distToBox = ([px, py]: Pt, b: El) => {
  const dx = Math.max((b.x ?? 0) - px, 0, px - ((b.x ?? 0) + (b.width ?? 0)));
  const dy = Math.max((b.y ?? 0) - py, 0, py - ((b.y ?? 0) + (b.height ?? 0)));
  return Math.hypot(dx, dy);
};

export function nearMissRule(s: Scene, extra: ReadonlySet<string> = new Set()): Suggestion[] {
  // One target per component: its outline when it has one (arrows bind there), else the shape.
  const targets = new Map<string, El>();
  for (const [elId, main] of s.owner) {
    const el = s.byId.get(elId)!;
    if (el.x === undefined || el.width === undefined) continue;
    if (!targets.has(main) || isOutline(el as OutlineEl)) targets.set(main, el);
  }
  // Boxes a suggestion is about to make components count too.
  for (const id of extra) if (!targets.has(id) && s.byId.get(id)?.width !== undefined) targets.set(id, s.byId.get(id)!);
  const out: Suggestion[] = [];
  for (const a of s.live) {
    if (a.type !== "arrow") continue;
    const ends = endsOf(a);
    if (!ends) continue;
    const bound = (b: { elementId: string } | null | undefined) => (b ? (s.owner.get(b.elementId) ?? (extra.has(b.elementId) ? b.elementId : undefined)) : undefined);
    const from = bound(a.startBinding);
    const to = bound(a.endBinding);
    for (const end of ["start", "end"] as const) {
      if ((end === "start" ? from : to) !== undefined) continue;
      const other = end === "start" ? to : from;
      const near = [...targets].filter(([main, el]) => main !== other && distToBox(ends[end], el) <= SNAP_PX);
      if (near.length !== 1) continue;
      const [, el] = near[0];
      out.push({ kind: "bind", arrowId: a.id, end, elementId: el.id, why: `the arrow's ${end} is ${Math.round(distToBox(ends[end], el))} px from a component` });
    }
  }
  return out;
}

// ---- rule: arrow labels -----------------------------------------------------------------------------

const READ_WORDS = ["read", "reads", "get", "gets", "fetch", "fetches", "query", "queries", "lookup", "lookups", "load", "loads"];
const WRITE_WORDS = ["write", "writes", "post", "posts", "save", "saves", "update", "updates", "put", "puts", "insert", "inserts", "store", "stores"];
const ASYNC_WORDS = ["async", "asynchronous", "publish", "publishes", "enqueue", "enqueues", "event", "events", "emit", "emits", "background"];
const has = (ws: string[], list: string[]) => ws.some((w) => list.includes(w));

export function arrowLabelRule(s: Scene, ops: readonly Op[] = []): Suggestion[] {
  const out: Suggestion[] = [];
  const arrowId = (a: El) => ((sdmOf(a)?.id as string | undefined) ?? a.id);
  const target = (b: { elementId: string } | null | undefined) => (b ? (s.owner.get(b.elementId) ?? b.elementId) : undefined);
  const typeOf = (elId: string | undefined) => (elId ? (sdmOf(s.byId.get(elId)!)?.type as string | undefined) : undefined);
  for (const a of s.live) {
    if (a.type !== "arrow") continue;
    const label = s.textOf.get(a.id);
    if (!label) continue;
    const lower = label.toLowerCase();
    const ws = lower.split(/[^a-z0-9_]+/).filter(Boolean);
    const cur = sdmOf(a) ?? {};
    const patch: { ops?: string[]; async?: boolean; order?: number; missOf?: string } = {};
    const why: string[] = [];
    // Operation names written as they are ("get_timeline"), else read and write words by kind.
    const named = ops.filter((o) => ws.includes(o.name.toLowerCase()));
    const reads = has(ws, READ_WORDS);
    const writes = has(ws, WRITE_WORDS);
    const byKind = named.length ? named : ops.filter((o) => (reads && o.kind === "read") || (writes && o.kind === "write"));
    if (byKind.length && byKind.length < ops.length && !cur.ops) {
      patch.ops = byKind.map((o) => o.name);
      why.push(`carries ${patch.ops.join(", ")}`);
    }
    if (has(ws, ASYNC_WORDS) && cur.async !== true) {
      patch.async = true;
      why.push("does not wait for a reply");
    }
    // "1.", "2)", "step 3": the order this call runs in, from its caller.
    const n = lower.match(/^\s*(?:step\s*)?(\d+)\s*[.):]?(?:\s|$)/);
    if (n && Number(n[1]) >= 1 && Number(n[1]) <= 20 && cur.order === undefined) {
      patch.order = Number(n[1]) - 1;
      why.push(`runs as step ${n[1]}`);
    }
    // "on miss": cache-aside, after the same caller's arrow to a cache.
    if (ws.includes("miss") || ws.includes("misses")) {
      const from = target(a.startBinding);
      const cacheCall = s.live.find((b) => b !== a && b.type === "arrow" && target(b.startBinding) === from && typeOf(target(b.endBinding)) === "cache");
      if (cacheCall && !cur.missOf) {
        patch.missOf = arrowId(cacheCall);
        why.push("runs only when the cache misses");
      }
    }
    if (why.length) out.push({ kind: "edge", arrowId: a.id, patch, why: `"${label}": ${why.join("; ")}` });
  }
  return out;
}

// ---- rule: counts on box labels ("x3") -------------------------------------------------------------

// The param a bare count means for each type. A word beside the number ("3 shards") picks another.
const COUNT_PARAM: Partial<Record<ComponentType, string>> = { app_server: "instances", worker: "instances", load_balancer: "instances", cache: "instances", database: "replicas", queue: "partitions", search_index: "shards" };
const COUNT_WORDS: Record<string, string> = { instance: "instances", instances: "instances", server: "instances", servers: "instances", node: "instances", nodes: "instances", replica: "replicas", replicas: "replicas", shard: "shards", shards: "shards", partition: "partitions", partitions: "partitions", consumer: "consumers", consumers: "consumers" };
const PARAMS_OF: Partial<Record<ComponentType, string[]>> = { app_server: ["instances"], worker: ["instances"], load_balancer: ["instances"], cache: ["instances"], database: ["replicas", "shards"], queue: ["partitions", "consumers"], search_index: ["shards"] };

export function readCount(label: string, type: ComponentType): { param: string; n: number } | null {
  const l = label.toLowerCase();
  const m = l.match(/(?:^|[^a-z0-9])[x×]\s?(\d{1,3})\b/) ?? l.match(/\b(\d{1,3})\s?[x×](?![a-z0-9])/) ?? l.match(/\b(\d{1,3})\s+([a-z]+)/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n >= 1 && n <= 999)) return null;
  const word = m[2] ? COUNT_WORDS[m[2]] : undefined;
  if (m[2] && !word) return null; // "2 regions": a number, not a count we model
  const param = word ?? COUNT_PARAM[type];
  if (!param || !(PARAMS_OF[type] ?? []).includes(param)) return null;
  return { param, n };
}

export function countRule(s: Scene, pending: readonly Suggestion[] = []): Suggestion[] {
  const out: Suggestion[] = [];
  const newType = new Map(pending.flatMap((x) => (x.kind === "node" ? [[x.elementId, x.type] as const] : [])));
  for (const e of s.live) {
    if (e.type === "arrow") continue;
    const type = (sdmOf(e)?.type as ComponentType | undefined) ?? newType.get(e.id);
    if (!type || (!isComponent(e) && !newType.has(e.id))) continue;
    const label = s.textOf.get(e.id) ?? (sdmOf(e)?.label as string | undefined);
    const c = label ? readCount(label, type) : null;
    if (!c) continue;
    const params = (sdmOf(e)?.params as Record<string, number> | undefined) ?? {};
    if (params[c.param] === c.n) continue;
    out.push({ kind: "params", elementId: e.id, params: { [c.param]: c.n }, why: `"${label}": ${c.n} ${c.param}` });
  }
  return out;
}

// ---- rule: reversed store arrows and return arrows -------------------------------------------------

// Stores answer and compute calls. Queue to worker is a correct arrow as drawn, so queues are neither.
const STORE_TYPES = new Set(["database", "cache", "object_store", "search_index"]);
const COMPUTE_TYPES = new Set(["app_server", "worker", "api_gateway", "load_balancer"]);

export function patternRule(s: Scene): Suggestion[] {
  const typeOf = (id: string | undefined) => (id ? (sdmOf(s.byId.get(id)!)?.type as string | undefined) : undefined);
  const ends = s.live
    .filter((a) => a.type === "arrow")
    .map((a) => ({ a, from: a.startBinding ? s.owner.get(a.startBinding.elementId) : undefined, to: a.endBinding ? s.owner.get(a.endBinding.elementId) : undefined }))
    .filter((x): x is { a: El; from: string; to: string } => !!x.from && !!x.to);
  const out: Suggestion[] = [];
  for (const x of ends) {
    if (!STORE_TYPES.has(typeOf(x.from)!) || STORE_TYPES.has(typeOf(x.to)!)) continue;
    // A reply drawn as its own arrow: the call the other way exists already.
    if (ends.some((y) => y.from === x.to && y.to === x.from)) {
      out.push({ kind: "drop", arrowId: x.a.id, why: "a reply drawn as an arrow: the call the other way already covers it" });
      continue;
    }
    // Store to compute, and nothing else reaches the store: the arrow points the wrong way.
    if (COMPUTE_TYPES.has(typeOf(x.to)!) && !ends.some((y) => y.to === x.from)) out.push({ kind: "flip", arrowId: x.a.id, why: "points from a store to the code that calls it; nothing else reaches the store" });
  }
  return out;
}

export type ReadOptions = { ops?: readonly Op[] };

export function suggest(elements: readonly CanvasElement[], opts: ReadOptions = {}): Suggestion[] {
  const s = scene(elements);
  const boxes = boxRule(s);
  return [...boxes, ...countRule(s, boxes), ...nearMissRule(s, new Set(boxes.map((b) => (b as { elementId: string }).elementId))), ...arrowLabelRule(s, opts.ops), ...patternRule(s)];
}

// Writes accepted suggestions into the scene. Only these change what the converter reads.
export function accept<T extends CanvasElement>(elements: readonly T[], accepted: readonly Suggestion[]): T[] {
  const patch = new Map<string, (e: El) => El>();
  const on = (id: string, f: (e: El) => El) => {
    const prev = patch.get(id);
    patch.set(id, prev ? (e) => f(prev(e)) : f);
  };
  const withSdm = (e: El, add: Sdm): El => ({ ...e, customData: { ...e.customData, sdm: { ...(sdmOf(e) ?? {}), ...add } } });
  for (const x of accepted) {
    if (x.kind === "node") on(x.elementId, (e) => withSdm(e, { type: x.type, profile: x.profile, params: {}, label: x.label }));
    else if (x.kind === "params") on(x.elementId, (e) => withSdm(e, { params: { ...((sdmOf(e)?.params as Sdm) ?? {}), ...x.params } }));
    else if (x.kind === "edge") on(x.arrowId, (e) => withSdm(e, x.patch));
    else if (x.kind === "bind") {
      on(x.arrowId, (e) => ({ ...e, [x.end === "start" ? "startBinding" : "endBinding"]: { elementId: x.elementId } }));
      // Excalidraw moves an arrow with a box only when the box lists it too.
      on(x.elementId, (e) => {
        const bound = ((e as { boundElements?: { id: string; type: string }[] | null }).boundElements ?? []).filter((b) => b.id !== x.arrowId);
        return { ...e, boundElements: [...bound, { id: x.arrowId, type: "arrow" }] } as El;
      });
    }
    else if (x.kind === "flip") on(x.arrowId, (e) => ({ ...e, startBinding: e.endBinding ?? null, endBinding: e.startBinding ?? null }));
    else if (x.kind === "drop") on(x.arrowId, (e) => ({ ...e, isDeleted: true }));
  }
  return elements.map((e) => (patch.has(e.id) ? (patch.get(e.id)!(e as El) as unknown as T) : e));
}
