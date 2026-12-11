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
  // source "ai": offered by the label model (read/ai.ts) for a label no rule could place.
  | { kind: "node"; elementId: string; type: ComponentType; profile: string; label: string; why: string; source?: "ai" }
  | { kind: "bind"; arrowId: string; end: "start" | "end"; elementId: string; why: string }
  | { kind: "edge"; arrowId: string; patch: { ops?: string[]; async?: boolean; order?: number; missOf?: string }; why: string }
  // copies: boxes drawn again to mean more of the same; accepting folds them into elementId.
  | { kind: "params"; elementId: string; params: Record<string, number>; why: string; copies?: string[] }
  | { kind: "flip"; arrowId: string; why: string }
  | { kind: "drop"; arrowId: string; why: string }
  // A line drawn where an arrow was meant: arrowId is the line, from and to the boxes at its ends.
  | { kind: "line"; arrowId: string; from: string; to: string; why: string };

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

// Arrows into and out of each element (by what they are bound to, outlines counted for their shape).
function degrees(s: Scene): { into: Map<string, number>; from: Map<string, number> } {
  const into = new Map<string, number>();
  const from = new Map<string, number>();
  const at = (b: { elementId: string } | null | undefined) => (b ? (s.owner.get(b.elementId) ?? b.elementId) : undefined);
  for (const a of s.live) {
    if (a.type !== "arrow") continue;
    const f = at(a.startBinding);
    const t = at(a.endBinding);
    if (f) from.set(f, (from.get(f) ?? 0) + 1);
    if (t) into.set(t, (into.get(t) ?? 0) + 1);
  }
  return { into, from };
}

const norm = (l: string) => l.toLowerCase().replace(/\s+/g, " ").trim();
// sdmCopyOf: a copy already folded into the component it stands for (accept() sets it).
const plainShapes = (s: Scene) => s.live.filter((e) => SHAPES.has(e.type) && !isComponent(e) && !e.customData?.sdmPart && !e.customData?.sdmEntity && !e.customData?.sdmCopyOf);

// Boxes with the same label drawn two or more times, close together: one thing, drawn as many to mean
// more of it ("three matcher boxes"). The copy with the most arrows stands for the group.
export function copyGroups(s: Scene): { main: string; copies: string[]; label: string }[] {
  const { into, from } = degrees(s);
  const byLabel = new Map<string, El[]>();
  for (const e of plainShapes(s)) {
    const l = s.textOf.get(e.id);
    if (l) byLabel.set(norm(l), [...(byLabel.get(norm(l)) ?? []), e]);
  }
  const out: { main: string; copies: string[]; label: string }[] = [];
  for (const [label, es] of byLabel) {
    if (es.length < 2) continue;
    // Close: each copy within one box size of another, as a stack or a row is drawn.
    const near = (a: El, b: El) => Math.abs((a.x ?? 0) - (b.x ?? 0)) <= Math.max(a.width ?? 0, 40) * 1.5 && Math.abs((a.y ?? 0) - (b.y ?? 0)) <= Math.max(a.height ?? 0, 40) * 1.5;
    if (!es.every((a) => es.some((b) => b !== a && near(a, b)))) continue;
    const deg = (e: El) => (into.get(e.id) ?? 0) + (from.get(e.id) ?? 0);
    const sorted = [...es].sort((a, b) => deg(b) - deg(a));
    out.push({ main: sorted[0].id, copies: sorted.slice(1).map((e) => e.id), label });
  }
  return out;
}

export function boxRule(s: Scene): Suggestion[] {
  const out: Suggestion[] = [];
  const { into, from } = degrees(s);
  const copies = new Set(copyGroups(s).flatMap((g) => g.copies));
  const reads = plainShapes(s).map((e) => ({ e, label: s.textOf.get(e.id), hit: s.textOf.has(e.id) ? aliasOf(s.textOf.get(e.id)!) : null }));
  // Requests start somewhere: is there a client on the board already, drawn or named?
  const hasClient = s.live.some((e) => (sdmOf(e)?.type as string | undefined) === "client") || reads.some((r) => r.hit?.type === "client");
  for (const { e, label, hit } of reads) {
    if (!label || copies.has(e.id)) continue;
    const ins = into.get(e.id) ?? 0;
    const outs = from.get(e.id) ?? 0;
    // Nothing calls it and it calls something: where requests start, whatever it is called ("app").
    if (!hasClient && ins === 0 && outs > 0 && (!hit || hit.type === "app_server")) {
      out.push({ kind: "node", elementId: e.id, type: "client", profile: "browser", label, why: `nothing calls "${label}" and it calls the rest: where requests start` });
      continue;
    }
    if (hit) {
      out.push({ kind: "node", elementId: e.id, type: hit.type, profile: hit.profile, label, why: `"${hit.word}" reads as ${hit.type.replaceAll("_", " ")}` });
      continue;
    }
    // A name we do not know, called and calling on: a service on the path.
    if (ins > 0 && outs > 0) out.push({ kind: "node", elementId: e.id, type: "app_server", profile: "generic", label, why: `"${label}" is called and calls on: a service on the path` });
  }
  return out;
}

// ---- rule: near-miss arrows ------------------------------------------------------------------------

// About the width of a fingertip at the board's usual zoom: close enough that the learner meant it.
export const SNAP_PX = 24;
// Further than that, up to about two fingertips, only when one box is at most half as far as any other.
export const REACH_PX = 64;

// The one box an end point was meant for, or none when it is not clear.
function nearest(pt: Pt, targets: readonly (readonly [string, El])[]): readonly [string, El, number] | null {
  const ranked = targets.map(([main, el]) => [main, el, distToBox(pt, el)] as const).sort((a, b) => a[2] - b[2]);
  if (!ranked.length) return null;
  const [d0, d1] = [ranked[0][2], ranked[1]?.[2] ?? Infinity];
  if (d0 <= SNAP_PX) return d1 > SNAP_PX ? ranked[0] : null;
  return d0 <= REACH_PX && d1 >= 2 * d0 ? ranked[0] : null;
}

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
      const hit = nearest(ends[end], [...targets].filter(([main]) => main !== other));
      if (!hit) continue;
      const [, el, d] = hit;
      out.push({ kind: "bind", arrowId: a.id, end, elementId: el.id, why: `the arrow's ${end} is ${Math.round(d)} px from a component` });
    }
  }
  return out;
}

// ---- rule: arrow labels -----------------------------------------------------------------------------

const READ_WORDS = ["read", "reads", "get", "gets", "fetch", "fetches", "query", "queries", "lookup", "lookups", "load", "loads"];
const WRITE_WORDS = ["write", "writes", "post", "posts", "save", "saves", "update", "updates", "put", "puts", "insert", "inserts", "store", "stores", "set", "sets"];
const ASYNC_WORDS = ["async", "asynchronous", "publish", "publishes", "enqueue", "enqueues", "event", "events", "emit", "emits", "background"];
const has = (ws: string[], list: string[]) => ws.some((w) => list.includes(w));

// Words too common to pick out one operation by.
const GENERIC = new Set(["get", "put", "post", "read", "write", "set", "the", "and", "for", "by", "id"]);
// The same word, a plural, or a shortening of at least four letters ("celebs" for celebrity).
const sameWord = (w: string, x: string) => {
  if (w === x || w === `${x}s` || `${w}s` === x) return true;
  const stemmed = w.endsWith("s") ? w.slice(0, -1) : w;
  return stemmed.length >= 4 && x.length > stemmed.length && x.startsWith(stemmed);
};
const tokens = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// Operations a label names in the learner's words: the name as written ("get_timeline"), its words in
// order ("seat map"), or a word only that operation's name has ("page" for view_page).
export function opsNamed(ws: readonly string[], ops: readonly Op[]): Op[] {
  return ops.filter((o) => {
    const t = tokens(o.name);
    if (ws.includes(o.name.toLowerCase())) return true;
    for (let i = 0; i + t.length <= ws.length; i++) if (t.every((x, k) => sameWord(ws[i + k], x))) return true;
    return t.some((x) => x.length > 2 && !GENERIC.has(x) && ws.some((w) => sameWord(w, x)) && ops.filter((p) => tokens(p.name).includes(x)).length === 1);
  });
}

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
    const named = opsNamed(ws, ops);
    const reads = has(ws, READ_WORDS);
    const writes = has(ws, WRITE_WORDS);
    const byKind = named.length ? named : ops.filter((o) => (reads && o.kind === "read") || (writes && o.kind === "write"));
    if (byKind.length && byKind.length < ops.length && !cur.ops) {
      patch.ops = byKind.map((o) => o.name);
      why.push(`carries ${patch.ops.join(", ")}`);
    }
    // "view event": a word of an operation's name is that operation, not a sign of an async call.
    const opWords = new Set(ops.flatMap((o) => tokens(o.name)));
    if (ws.some((w) => ASYNC_WORDS.includes(w) && !opWords.has(w)) && cur.async !== true) {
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
        // The miss path runs after the cache call, as the converter's own cache-aside does.
        if (cur.order === undefined && patch.order === undefined) patch.order = ((sdmOf(cacheCall)?.order as number | undefined) ?? 0) + 1;
        // It carries what the cache call carries: a miss happens only to requests that asked the cache.
        const cacheOps = sdmOf(cacheCall)?.ops as string[] | undefined;
        if (cacheOps?.length && !cur.ops && !patch.ops) patch.ops = [...cacheOps];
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
  for (const g of copyGroups(s)) {
    const type = (sdmOf(s.byId.get(g.main)!)?.type as ComponentType | undefined) ?? newType.get(g.main) ?? aliasOf(g.label)?.type;
    const param = type ? COUNT_PARAM[type] : undefined;
    if (!param) continue;
    out.push({ kind: "params", elementId: g.main, params: { [param]: g.copies.length + 1 }, copies: g.copies, why: `"${g.label}" drawn ${g.copies.length + 1} times: ${g.copies.length + 1} ${param}` });
  }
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

// A reply drawn as its own arrow between two services: the call the other way exists, and this one is
// labelled as an answer ("200", "ok", "json").
const REPLY_WORDS = ["ok", "response", "responses", "reply", "replies", "return", "returns", "result", "results", "ack", "done", "json", "html", "xml"];
// An HTTP success or redirect status (RFC 9110 section 15): 200, 202, 304.
const isReply = (w: string) => REPLY_WORDS.includes(w) || /^[23]\d\d$/.test(w);

export function replyRule(s: Scene, already: ReadonlySet<string> = new Set()): Suggestion[] {
  const at = (b: { elementId: string } | null | undefined) => (b ? (s.owner.get(b.elementId) ?? b.elementId) : undefined);
  const arrows = s.live.filter((a) => a.type === "arrow").map((a) => ({ a, from: at(a.startBinding), to: at(a.endBinding) }));
  const out: Suggestion[] = [];
  for (const x of arrows) {
    if (!x.from || !x.to || already.has(x.a.id)) continue;
    const ws = (s.textOf.get(x.a.id) ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (!ws.length || !ws.every(isReply)) continue;
    if (!arrows.some((y) => y.from === x.to && y.to === x.from)) continue;
    out.push({ kind: "drop", arrowId: x.a.id, why: `"${s.textOf.get(x.a.id)}" is the answer to the call drawn the other way` });
  }
  return out;
}

// A line (not an arrow) from one box to another: the learner meant a call. Which way it goes: into a
// store, out of a client, from a queue to what consumes it; otherwise the way it was drawn.
const STORES = new Set(["database", "cache", "object_store", "search_index"]);
export function lineRule(s: Scene, pendingTypes: ReadonlyMap<string, string> = new Map()): Suggestion[] {
  const targets: [string, El][] = [];
  const seen = new Set<string>();
  for (const [elId, main] of s.owner) {
    const el = s.byId.get(elId)!;
    if (el.x === undefined || el.width === undefined || seen.has(main)) continue;
    if (isOutline(el as OutlineEl) || elId === main) {
      targets.push([main, el]);
      seen.add(main);
    }
  }
  for (const id of pendingTypes.keys()) if (!seen.has(id) && s.byId.get(id)?.width !== undefined) targets.push([id, s.byId.get(id)!]);
  const typeOf = (id: string) => (sdmOf(s.byId.get(id)!)?.type as string | undefined) ?? pendingTypes.get(id);
  const out: Suggestion[] = [];
  for (const l of s.live) {
    if (l.type !== "line" || l.customData?.sdmPart || !l.points || l.points.length < 2) continue;
    const ends = endsOf(l);
    if (!ends) continue;
    const a = nearest(ends.start, targets);
    const b = a && nearest(ends.end, targets.filter(([m]) => m !== a[0]));
    if (!a || !b) continue;
    let [from, to] = [a[0], b[0]];
    const [ta, tb] = [typeOf(from), typeOf(to)];
    const flip = (STORES.has(ta ?? "") && !STORES.has(tb ?? "")) || (tb === "client" && ta !== "client") || (tb === "queue" && ta === "worker");
    if (flip) [from, to] = [to, from];
    out.push({ kind: "line", arrowId: l.id, from, to, why: "a line from one component to another: read as a call" });
  }
  return out;
}

export type ReadOptions = { ops?: readonly Op[] };

export function suggest(elements: readonly CanvasElement[], opts: ReadOptions = {}): Suggestion[] {
  const s = scene(elements);
  const boxes = boxRule(s);
  const pending = new Map(boxes.flatMap((b) => (b.kind === "node" ? [[b.elementId, b.type as string] as const] : [])));
  const patterns = patternRule(s);
  const dropped = new Set(patterns.map((p) => (p as { arrowId: string }).arrowId));
  return [...boxes, ...countRule(s, boxes), ...nearMissRule(s, new Set(pending.keys())), ...arrowLabelRule(s, opts.ops), ...patterns, ...replyRule(s, dropped), ...lineRule(s, pending)];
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
    else if (x.kind === "params") {
      on(x.elementId, (e) => withSdm(e, { params: { ...((sdmOf(e)?.params as Sdm) ?? {}), ...x.params } }));
      // Arrows drawn to any copy go to the one that stands for them all.
      const copies = new Set(x.copies ?? []);
      for (const c of copies) on(c, (e) => ({ ...e, customData: { ...e.customData, sdmCopyOf: x.elementId } }));
      if (copies.size)
        for (const a of elements as readonly El[]) {
          if (a.type !== "arrow") continue;
          const s0 = a.startBinding && copies.has(a.startBinding.elementId);
          const e0 = a.endBinding && copies.has(a.endBinding.elementId);
          if (s0 || e0) on(a.id, (e) => ({ ...e, ...(s0 ? { startBinding: { ...e.startBinding!, elementId: x.elementId } } : {}), ...(e0 ? { endBinding: { ...e.endBinding!, elementId: x.elementId } } : {}) }));
        }
    }
    else if (x.kind === "line") {
      on(x.arrowId, (e) => {
        const ends = endsOf(e);
        const box = (id: string) => (elements as readonly El[]).find((b) => b.id === id);
        // Keep the drawn points; run them the other way when the call goes against the drawing.
        const fromBox = box(x.from);
        const reversed = !!ends && !!fromBox && distToBox(ends.end, fromBox) < distToBox(ends.start, fromBox);
        const pts = e.points ?? [];
        const last = pts[pts.length - 1] ?? [0, 0];
        const points = reversed ? [...pts].reverse().map(([px, py]) => [px - last[0], py - last[1]]) : pts;
        const { polygon: _p, ...rest } = e as El & { polygon?: boolean };
        void _p;
        return { ...rest, type: "arrow", x: reversed ? (e.x ?? 0) + last[0] : e.x, y: reversed ? (e.y ?? 0) + last[1] : e.y, points, startBinding: { elementId: x.from }, endBinding: { elementId: x.to }, startArrowhead: null, endArrowhead: "arrow", elbowed: false } as El;
      });
      for (const id of [x.from, x.to])
        on(id, (e) => {
          const bound = ((e as { boundElements?: { id: string; type: string }[] | null }).boundElements ?? []).filter((b) => b.id !== x.arrowId);
          return { ...e, boundElements: [...bound, { id: x.arrowId, type: "arrow" }] } as El;
        });
    }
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
