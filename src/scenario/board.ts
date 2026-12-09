// Pure helpers between the Excalidraw scene and the design graph. No Excalidraw import, so they run
// under plain vitest. The scene is the source of truth; the graph is derived from it on every change.
import { ComponentParams, PROFILES, type ComponentType } from "@/src/contracts/components";
import type { DesignGraph } from "@/src/contracts/graph";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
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
};

export const profilesFor = (t: ComponentType): readonly string[] => PROFILES[t];
export const paramKeysFor = (t: ComponentType) => Object.keys(ComponentParams[t].shape);

export type Box = { x: number; y: number; w: number; h: number };
export type ViewState = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };

// Where a new component goes: the first free slot inside the visible board, clear of Excalidraw's
// own panels (style sidebar on the left on wide screens, tool column on the right on phones, the
// top toolbar and the bottom zoom bar). Falls back to a stagger around the centre when it is full.
export function pickSpawn(view: ViewState, existing: readonly Box[], size: { w: number; h: number }): { x: number; y: number } {
  const wide = view.width >= 640;
  const inset = { left: wide ? 232 : 16, right: wide ? 16 : 64, top: 76, bottom: 72 };
  const z = view.zoom || 1;
  const toScene = (px: number, py: number) => ({ x: px / z - view.scrollX, y: py / z - view.scrollY });
  const tl = toScene(inset.left, inset.top);
  const br = toScene(view.width - inset.right, view.height - inset.bottom);
  const gap = 24;
  const free = (x: number, y: number) => existing.every((b) => x + size.w + gap <= b.x || b.x + b.w + gap <= x || y + size.h + gap <= b.y || b.y + b.h + gap <= y);
  for (let y = tl.y; y + size.h <= br.y; y += size.h + gap) {
    for (let x = tl.x; x + size.w <= br.x; x += size.w + gap) if (free(x, y)) return { x, y };
  }
  const n = existing.length % 6;
  const cx = (tl.x + br.x) / 2 - size.w / 2;
  const cy = (tl.y + br.y) / 2 - size.h / 2;
  return { x: cx + n * 20, y: cy + n * 20 };
}

// What the person has selected, as the inspector sees it. Clicking a kit shape selects its whole
// group (outline plus marks), so many element ids can still mean one component.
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
