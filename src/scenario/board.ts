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

// Where a new component goes: a free slot on a grid to the right of the current content.
export function nextSlot(elements: readonly BoardElement[]): { x: number; y: number } {
  const shapes = elements.filter((e) => e.type !== "arrow" && !e.isDeleted && !e.containerId);
  const n = shapes.length;
  // Offset clear of Excalidraw's top toolbar.
  return { x: 40 + (n % 3) * 260, y: 110 + Math.floor(n / 3) * 140 };
}
