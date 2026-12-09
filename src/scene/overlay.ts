// HTML labels over the SVG. They keep fixed CSS sizes at any zoom. Provides projected anchors and
// boxes for the overlay, plus greedy priority fallback collision resolution.
import { toScreen } from "./camera";
import { topAnchor } from "./geometry";
import { project, type Box, type Pt } from "./iso";
import type { Entity } from "./types";

export type Rect = {
  id: string; x: number; y: number; w: number; h: number; priority: number;
  alts?: { dx: number; dy: number }[]; // other places this label may sit, as offsets from (x, y)
};

export const boxesOverlap = (a: Box, b: Box, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

// Scene-unit anchor of an entity's label: centred horizontally, at the height of its back corner.
export function entityAnchor(e: Entity): Pt {
  const [x, y, z] = topAnchor(e);
  return [project(x, y, z)[0], project(e.at[0], e.at[1], z)[1]];
}

// Map a scene-unit point to stage CSS pixels through the current camera viewBox.
export const projectAnchor = (vb: Box, width: number, height: number, pt: Pt): Pt =>
  toScreen(vb, width, height, pt);

// Map a scene-unit bounding box to stage CSS pixels through the current camera viewBox.
export function projectBox(vb: Box, width: number, height: number, box: Box): Box {
  const [x0, y0] = toScreen(vb, width, height, [box.x, box.y]);
  const [x1, y1] = toScreen(vb, width, height, [box.x + box.w, box.y + box.h]);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type Layout = { collapsed: Set<string>; moved: Map<string, number> /* id -> index into alts */ };

// Greedy by priority (ties: earlier first).
export function collide(rects: Rect[], gap = 4): Layout {
  const order = rects.map((r, i) => ({ r, i })).sort((a, b) => b.r.priority - a.r.priority || a.i - b.i);
  const kept: Rect[] = [];
  const collapsed = new Set<string>();
  const moved = new Map<string, number>();
  const fits = (r: Rect) => !kept.some((k) => boxesOverlap(k, r, gap));
  for (const { r } of order) {
    if (fits(r)) { kept.push(r); continue; }
    const alt = (r.alts ?? []).findIndex((a) => fits({ ...r, x: r.x + a.dx, y: r.y + a.dy }));
    if (alt >= 0) {
      const a = r.alts![alt];
      kept.push({ ...r, x: r.x + a.dx, y: r.y + a.dy });
      moved.set(r.id, alt);
    } else collapsed.add(r.id);
  }
  return { collapsed, moved };
}
