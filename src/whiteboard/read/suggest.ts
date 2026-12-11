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

export type ReadOptions = { ops?: readonly Op[] };

export function suggest(elements: readonly CanvasElement[], opts: ReadOptions = {}): Suggestion[] {
  void opts;
  const s = scene(elements);
  return [...boxRule(s)];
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
    else if (x.kind === "bind") on(x.arrowId, (e) => ({ ...e, [x.end === "start" ? "startBinding" : "endBinding"]: { elementId: x.elementId } }));
    else if (x.kind === "flip") on(x.arrowId, (e) => ({ ...e, startBinding: e.endBinding ?? null, endBinding: e.startBinding ?? null }));
    else if (x.kind === "drop") on(x.arrowId, (e) => ({ ...e, isDeleted: true }));
  }
  return elements.map((e) => (patch.has(e.id) ? (patch.get(e.id)!(e as El) as unknown as T) : e));
}
