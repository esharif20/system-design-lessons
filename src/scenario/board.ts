// Pure helpers between the Excalidraw scene and the design graph. No Excalidraw import, so they run
// under plain vitest. The scene is the source of truth; the graph is derived from it on every change.
import { ComponentParams, PROFILES, type ComponentType } from "@/src/contracts/components";
import type { DesignGraph } from "@/src/contracts/graph";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { canvasToModel, entityOf } from "@/src/whiteboard/toModel";
import type { DataModelKind, Domain } from "@/src/contracts/scenario";
import type { SdmEntityData } from "@/src/whiteboard/types";
import type { CanvasElement } from "@/src/whiteboard/types";

export type BoardElement = CanvasElement & {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  version?: number;
  versionNonce?: number;
  containerId?: string | null;
};

type Sdm = Record<string, unknown>;
export const sdmOf = (el: BoardElement | undefined): Sdm => ((el?.customData?.sdm as Sdm | undefined) ?? {});

// A copy with the sdm data merged and the version bumped, so Excalidraw accepts it from updateScene.
export function patchSdm<T extends BoardElement>(el: T, patch: Sdm): T {
  const sdm: Sdm = { ...sdmOf(el), ...patch };
  for (const k of Object.keys(sdm)) if (sdm[k] === undefined) delete sdm[k];
  return { ...el, customData: { ...el.customData, sdm }, version: (el.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) };
}

export function patchParams<T extends BoardElement>(el: T, key: string, value: number | undefined): T {
  const params = { ...((sdmOf(el).params as Record<string, number> | undefined) ?? {}) };
  if (value === undefined) delete params[key];
  else params[key] = value;
  return patchSdm(el, { params });
}

// Cache-aside can be switched off per arrow: the converter would otherwise infer it again.
export const CACHE_ASIDE_OFF = "cacheAsideOff";

// Graph from the scene. Bound label text is part of its shape, not a doodle, so it is skipped quietly.
export function boardToGraph(elements: readonly BoardElement[]): { graph: DesignGraph; warnings: string[] } {
  const live = elements.filter((e) => !(e.type === "text" && e.containerId));
  const { graph, warnings } = canvasToGraph(live);
  const off = new Map(live.filter((e) => sdmOf(e)[CACHE_ASIDE_OFF] === true).map((e) => [e.id, e]));
  if (off.size === 0) return { graph, warnings };
  const edges = graph.edges.map((e) => {
    const el = off.get(e.id);
    if (!el || !e.missOf || sdmOf(el).missOf) return e;
    const { missOf: _drop, ...rest } = e;
    void _drop;
    return { ...rest, order: typeof sdmOf(el).order === "number" ? (sdmOf(el).order as number) : 0 };
  });
  return { graph: { ...graph, edges }, warnings };
}

// Arrows the converter treated as a cache-aside miss path although the person did not set it.
export function inferredCacheAside(elements: readonly BoardElement[], graph: DesignGraph): Map<string, { cacheEdge: string; on: boolean }> {
  const out = new Map<string, { cacheEdge: string; on: boolean }>();
  const plain = canvasToGraph(elements.filter((e) => !(e.type === "text" && e.containerId))).graph;
  for (const e of plain.edges) {
    const el = elements.find((x) => x.id === e.id);
    if (e.missOf && !sdmOf(el).missOf) out.set(e.id, { cacheEdge: e.missOf, on: sdmOf(el)[CACHE_ASIDE_OFF] !== true });
  }
  void graph;
  return out;
}

export type ParamField = { key: string; label: string; min: number; max: number; step: number; unit?: string };
const F = {
  instances: { key: "instances", label: "Instances", min: 1, max: 64, step: 1 },
  concurrency: { key: "concurrency", label: "Workers per instance", min: 1, max: 64, step: 1 },
  serviceMs: { key: "serviceMs", label: "Mean service time", min: 1, max: 2000, step: 1, unit: "ms" },
  maxQueue: { key: "maxQueue", label: "Queue limit per instance", min: 1, max: 5000, step: 1 },
  hitRate: { key: "hitRate", label: "Hit rate", min: 0, max: 1, step: 0.01 },
  replicas: { key: "replicas", label: "Replicas", min: 1, max: 16, step: 1 },
  shards: { key: "shards", label: "Shards", min: 1, max: 64, step: 1 },
  partitions: { key: "partitions", label: "Partitions", min: 1, max: 64, step: 1 },
  consumers: { key: "consumers", label: "Consumers", min: 1, max: 64, step: 1 },
  inputTokens: { key: "inputTokens", label: "Input tokens", min: 1, max: 100_000, step: 50 },
  outputTokens: { key: "outputTokens", label: "Output tokens", min: 1, max: 20_000, step: 10 },
  storedGb: { key: "storedGb", label: "Data stored", min: 0, max: 1_000_000, step: 10, unit: "GB" },
  rps: { key: "rps", label: "Limit", min: 1, max: 1_000_000, step: 10, unit: "req/s" },
  fastServiceMs: { key: "serviceMs", label: "Mean service time", min: 0.1, max: 100, step: 0.1, unit: "ms" },
} satisfies Record<string, ParamField>;

// Exactly the keys ComponentParams accepts per type; a test keeps this in step with the contract.
export const PARAM_FIELDS: Record<ComponentType, ParamField[]> = {
  client: [],
  load_balancer: [F.instances],
  app_server: [F.instances, F.concurrency, F.serviceMs, F.maxQueue],
  cache: [F.instances, F.hitRate, F.serviceMs],
  database: [F.replicas, F.shards, F.concurrency, F.serviceMs],
  queue: [F.partitions, F.consumers, F.serviceMs],
  llm_call: [F.inputTokens, F.outputTokens, F.concurrency, F.serviceMs],
  cdn: [F.hitRate, F.fastServiceMs],
  object_store: [F.storedGb, F.serviceMs],
  search_index: [F.shards, F.concurrency, F.serviceMs],
  api_gateway: [F.instances, F.fastServiceMs],
  worker: [F.instances, F.concurrency, F.serviceMs, F.maxQueue],
  rate_limiter: [F.rps, F.fastServiceMs],
};

export const profilesFor = (t: ComponentType): readonly string[] => PROFILES[t];
export const paramKeysFor = (t: ComponentType) => Object.keys(ComponentParams[t].shape);

export type Box = { x: number; y: number; w: number; h: number };
// The box around everything drawn in an element's group: a kit component's marks reach past its
// outline (the funnel's neck, the laptop's base). A line's x and y are where its points start, not
// its top-left corner, so its points are measured too. Rotation is ignored, as the kit never rotates.
export function groupBox(elements: readonly BoardElement[], el: BoardElement): Box {
  const group = (el as { groupIds?: readonly string[] }).groupIds?.at(-1);
  const parts = group ? elements.filter((e) => !e.isDeleted && e.type !== "arrow" && (e as { groupIds?: readonly string[] }).groupIds?.includes(group)) : [el];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of parts) {
    const pts = (e as { points?: readonly (readonly [number, number])[] }).points ?? [[0, 0]];
    const ex = (e.x ?? 0) + Math.min(...pts.map((p) => p[0]));
    const ey = (e.y ?? 0) + Math.min(...pts.map((p) => p[1]));
    x0 = Math.min(x0, ex); y0 = Math.min(y0, ey);
    x1 = Math.max(x1, ex + (e.width ?? 0)); y1 = Math.max(y1, ey + (e.height ?? 0));
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
export type ViewState = { scrollX: number; scrollY: number; zoom: number; width: number; height: number; rem?: number };

// Where a new component goes: the first free slot inside the visible board, clear of Excalidraw's
// own panels (style sidebar on the left on wide screens, tool column on the right on phones, the
// top toolbar and hint). Excalidraw sizes those in rem, so the insets follow the root size. When the visible board is full the scan carries on below it, and the
// caller scrolls the new shape into view, so shapes never land on top of each other.
export function pickSpawn(view: ViewState, existing: readonly Box[], size: { w: number; h: number }): { x: number; y: number } {
  const wide = view.width >= 640;
  const k = (view.rem ?? 16) / 16;
  const inset = { left: (wide ? 232 : 16) * k, right: (wide ? 16 : 64) * k, top: (wide ? 100 : 76) * k };
  const z = view.zoom || 1;
  const left = inset.left / z - view.scrollX;
  const top = inset.top / z - view.scrollY;
  const right = (view.width - inset.right) / z - view.scrollX;
  const gap = 24;
  const free = (x: number, y: number) => existing.every((b) => x + size.w + gap <= b.x || b.x + b.w + gap <= x || y + size.h + gap <= b.y || b.y + b.h + gap <= y);
  const cols = Math.max(1, Math.floor((right - left + gap) / (size.w + gap)));
  for (let row = 0; ; row++) {
    for (let col = 0; col < cols; col++) {
      const x = left + col * (size.w + gap);
      const y = top + row * (size.h + gap);
      if (free(x, y)) return { x, y };
    }
  }
}

export type Selected = { elementId: string; kind: "node" | "edge"; sdmId: string } | null;
export function resolveSelection(elements: readonly BoardElement[], selectedIds: readonly string[]): Selected {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const nodes = new Set<string>();
  const arrows: BoardElement[] = [];
  for (const id of selectedIds) {
    let el = byId.get(id);
    if (el?.containerId) el = byId.get(el.containerId);
    if (!el || el.isDeleted) continue;
    const sdm = sdmOf(el);
    const part = (el.customData?.sdmPart as { of?: string } | undefined)?.of;
    if (el.type === "arrow") arrows.push(el);
    else if (sdm.type) nodes.add(String(sdm.id));
    else if (part) nodes.add(part);
  }
  if (arrows.length === 1 && nodes.size === 0) return { elementId: arrows[0].id, kind: "edge", sdmId: arrows[0].id };
  if (nodes.size === 1 && arrows.length === 0) {
    const sdmId = [...nodes][0];
    const outline = elements.find((e) => !e.isDeleted && e.type !== "arrow" && sdmOf(e).id === sdmId && sdmOf(e).type);
    return outline ? { elementId: outline.id, kind: "node", sdmId } : null;
  }
  return null;
}

// The names the person sees on their components: the text bound to each outline, else the type name.
export function nodeLabels(elements: readonly BoardElement[], fallback: (sdmId: string) => string): (sdmId: string) => string {
  const out = new Map<string, string>();
  const outlines = new Map(elements.filter((e) => !e.isDeleted && sdmOf(e).type).map((e) => [e.id, String(sdmOf(e).id)]));
  for (const e of elements) {
    const text = (e as BoardElement & { text?: string }).text;
    if (e.isDeleted || e.type !== "text" || !e.containerId || !text?.trim()) continue;
    const id = outlines.get(e.containerId);
    if (id) out.set(id, text.replace(/\s+/g, " ").trim());
  }
  return (id) => out.get(id) ?? fallback(id);
}

// Data-model boards (ADR 0009). The model from the scene, beside the graph.
export const boardToModel = (elements: readonly BoardElement[], domain: Domain) => canvasToModel(elements, domain);

// A copy of a card with its entity data merged and the version bumped, as patchSdm does for components.
export function patchEntity<T extends BoardElement>(el: T, patch: Partial<Omit<SdmEntityData, "id">>): T {
  const cur = entityOf(el);
  if (!cur) return el;
  const next: SdmEntityData = { ...cur, ...patch, storage: { ...cur.storage, ...patch.storage } };
  return { ...el, customData: { ...el.customData, sdmEntity: next }, version: (el.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) };
}
export const patchStoreKind = <T extends BoardElement>(el: T, kind: DataModelKind): T => patchSdm(el, { storeKind: kind });

// The entity card selected, by its own element or its label: the entity inspector shows for it.
export function resolveEntitySelection(elements: readonly BoardElement[], selectedIds: readonly string[]): { elementId: string; entityId: string } | null {
  const byId = new Map(elements.map((e) => [e.id, e]));
  const found = new Map<string, string>();
  for (const id of selectedIds) {
    let el = byId.get(id);
    if (el?.containerId) el = byId.get(el.containerId);
    const card = el && !el.isDeleted ? entityOf(el) : undefined;
    if (el && card) found.set(el.id, card.id);
  }
  if (found.size !== 1 || selectedIds.some((id) => !found.has(id) && !found.has(byId.get(id)?.containerId ?? ""))) return null;
  const [[elementId, entityId]] = [...found];
  return { elementId, entityId };
}

// The databases on the board a card can be kept in, with the names the person gave them.
export function storesOnBoard(elements: readonly BoardElement[], label: (sdmId: string) => string): { id: string; label: string }[] {
  return elements.filter((e) => !e.isDeleted && sdmOf(e).type === "database").map((e) => ({ id: String(sdmOf(e).id), label: label(String(sdmOf(e).id)) }));
}


// Whether any shape overlaps the visible part of the board, in scene coordinates.
export function anyInView(els: readonly { x: number; y: number; width: number; height: number }[], v: { scrollX: number; scrollY: number; zoom: number; width: number; height: number }): boolean {
  const x0 = -v.scrollX, y0 = -v.scrollY, x1 = x0 + v.width / v.zoom, y1 = y0 + v.height / v.zoom;
  return els.some((e) => {
    const ax = Math.min(e.x, e.x + e.width), bx = Math.max(e.x, e.x + e.width);
    const ay = Math.min(e.y, e.y + e.height), by = Math.max(e.y, e.y + e.height);
    return bx >= x0 && ax <= x1 && by >= y0 && ay <= y1;
  });
}
