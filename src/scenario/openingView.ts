// Where a read-only drawing opens: whole when it fits at a readable size, else at its top left, where a
// design starts.
import type { Box } from "./board";

export type Opening = { zoom: number; scrollX: number; scrollY: number };

// `all`: the whole drawing. `parts`: its components. `minZoom`: it never opens smaller than this.
export function openingView(all: Box, parts: readonly Box[], width: number, height: number, minZoom: number): Opening {
  const [side, top, bottom] = [Math.min(32, width * 0.05), width < 640 ? 76 : 60, width < 640 ? 56 : 24]; // the caption and a box's tag sit in the top margin, a phone's hint to drag in the bottom one
  const room = { w: width - 2 * side, h: height - top - bottom };
  const zoom = Math.max(minZoom, Math.min(room.w / all.w, room.h / all.h, 1.1));
  const fits = all.w * zoom <= room.w + 0.5 && all.h * zoom <= room.h + 0.5;
  if (fits) return { zoom, scrollX: (width - all.w * zoom) / 2 / zoom - all.x, scrollY: (top + (room.h - all.h * zoom) / 2) / zoom - all.y };
  const scrollX = Math.max(side, (width - all.w * zoom) / 2) / zoom - all.x;
  // Up to the top of what is in view, not of the whole drawing, whose highest box may be off to the right.
  const seen = parts.filter((p) => (p.x + p.w / 2 + scrollX) * zoom < width);
  if (!seen.length) return { zoom, scrollX, scrollY: top / zoom - all.y };
  const first = seen.reduce((a, p) => (p.x < a.x ? p : a));
  // Where those are taller than the view, the first box stays in it.
  const from = Math.max(Math.min(...seen.map((p) => p.y)), first.y + first.h - room.h / zoom);
  return { zoom, scrollX, scrollY: top / zoom - from };
}
