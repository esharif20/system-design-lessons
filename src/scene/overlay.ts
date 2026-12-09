// HTML labels over the SVG. They keep fixed CSS sizes at any zoom. When two overlap, a label that
// can move (a link tag slides along its link) tries its other spots first; otherwise the one with
// the lower priority collapses to an icon chip (expanded again on tap).
export type Rect = {
  id: string; x: number; y: number; w: number; h: number; priority: number;
  alts?: { dx: number; dy: number }[]; // other places this label may sit, as offsets from (x, y)
};

const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

export type Layout = { collapsed: Set<string>; moved: Map<string, number> /* id -> index into alts */ };

// Greedy by priority (ties: earlier first).
export function collide(rects: Rect[], gap = 4): Layout {
  const order = rects.map((r, i) => ({ r, i })).sort((a, b) => b.r.priority - a.r.priority || a.i - b.i);
  const kept: Rect[] = [];
  const collapsed = new Set<string>();
  const moved = new Map<string, number>();
  const fits = (r: Rect) => !kept.some((k) => overlaps(k, r, gap));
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
