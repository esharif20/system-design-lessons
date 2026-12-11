// Where the coach card goes beside what it points at: the first side with room, never over the target.
export type Rect = { x: number; y: number; w: number; h: number };
const GAP = 18;
const EDGE = 12;

export function union(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

export type Side = "below" | "right";

// prefer: the side tried first. A row of results reads better with the card beside it than over it.
export function place(target: Rect | null, card: { w: number; h: number }, view: { w: number; h: number }, prefer: Side = "below"): { x: number; y: number } {
  const clamp = (v: number, hi: number) => Math.max(EDGE, Math.min(v, hi - EDGE));
  const corner = { x: clamp(view.w - card.w - 24, view.w - card.w), y: clamp(view.h - card.h - 96, view.h - card.h) };
  if (!target) return corner;
  const x = clamp(target.x + target.w / 2 - card.w / 2, view.w - card.w);
  const y = clamp(target.y + target.h / 2 - card.h / 2, view.h - card.h);
  const right = target.x + target.w + GAP + card.w <= view.w - EDGE;
  if (prefer === "right" && right) return { x: target.x + target.w + GAP, y };
  if (target.y + target.h + GAP + card.h <= view.h - EDGE) return { x, y: target.y + target.h + GAP };
  if (target.y - GAP - card.h >= EDGE) return { x, y: target.y - GAP - card.h };
  if (right) return { x: target.x + target.w + GAP, y };
  if (target.x - GAP - card.w >= EDGE) return { x: target.x - GAP - card.w, y };
  return corner;
}
