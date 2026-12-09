// HTML labels over the SVG. They keep fixed CSS sizes at any zoom; when two overlap, the one with the
// lower priority collapses to an icon chip (expanded again on tap).
export type Rect = { id: string; x: number; y: number; w: number; h: number; priority: number };

const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

// Greedy by priority (ties: earlier first). Returns the ids that collapse.
export function collide(rects: Rect[], gap = 4): Set<string> {
  const order = rects.map((r, i) => ({ r, i })).sort((a, b) => b.r.priority - a.r.priority || a.i - b.i);
  const kept: Rect[] = [];
  const collapsed = new Set<string>();
  for (const { r } of order) {
    if (kept.some((k) => overlaps(k, r, gap))) collapsed.add(r.id);
    else kept.push(r);
  }
  return collapsed;
}
