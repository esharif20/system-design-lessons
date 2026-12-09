// Size and anchor points of each entity kind, in cells. Primitives draw to these sizes and the
// camera, links and labels read them, so one table keeps them in step.
import { boundsOf, project, type Box, type P3, type Pt } from "./iso";
import type { Entity, EntityKind, Tone } from "./types";

export type Size = { w: number; d: number; h: number };

const SIZE: Record<EntityKind, Size> = {
  client: { w: 1.6, d: 1.2, h: 0.9 },
  crowd: { w: 3, d: 3, h: 1.1 },
  author: { w: 1.2, d: 1.2, h: 1.1 },
  load_balancer: { w: 2.4, d: 2, h: 0.6 },
  app_server: { w: 2, d: 2, h: 1.6 },
  cache: { w: 2, d: 2, h: 1.2 },
  database: { w: 2, d: 2, h: 1.4 },
  queue: { w: 4, d: 1.2, h: 0.1 },
  llm_call: { w: 2, d: 2, h: 1.2 },
  followers: { w: 4.1, d: 3, h: 0.9 },
};

export const SLAB_H = 0.36; // one app-server instance
export const MAX_SLABS = 4;

export function sizeOf(e: Entity): Size {
  if (e.kind === "database" && (e.shards ?? 1) > 1) return { w: 3.6, d: 2, h: 1.0 };
  if (e.kind === "app_server") return { w: 2, d: 2, h: Math.min(MAX_SLABS, Math.max(1, e.instances ?? 1)) * SLAB_H + 0.05 };
  return SIZE[e.kind];
}

export const DEFAULT_TONE: Record<EntityKind, Tone> = {
  client: "neutral", crowd: "neutral", author: "neutral", followers: "memory",
  load_balancer: "compute", app_server: "compute", cache: "memory", database: "storage", queue: "async", llm_call: "model",
};
export const toneOf = (e: Entity): Tone => e.tone ?? DEFAULT_TONE[e.kind];

export const centre = (e: Entity): Pt => {
  const s = sizeOf(e);
  return [e.at[0] + s.w / 2, e.at[1] + s.d / 2];
};

// Where the label sits: above the top of the entity, at its centre.
export const topAnchor = (e: Entity): P3 => {
  const [cx, cy] = centre(e);
  return [cx, cy, sizeOf(e).h];
};

// Screen box of the whole entity (footprint plus height), for the camera.
export function screenBox(e: Entity): Box {
  const s = sizeOf(e);
  const [x, y] = e.at;
  const pts: Pt[] = [];
  for (const z of [0, s.h]) for (const [px, py] of [[x, y], [x + s.w, y], [x + s.w, y + s.d], [x, y + s.d]]) pts.push(project(px, py, z));
  return boundsOf(pts);
}

// How far a link stops short of the entity's centre along each axis: half the footprint plus a gap.
export const trim = (e: Entity, alongX: boolean): number => (alongX ? sizeOf(e).w : sizeOf(e).d) / 2 + 0.35;
