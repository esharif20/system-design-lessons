// Where the coach card sits: a home at the board's top right, so it is always in the same place and the
// drawing is fitted beside it (src/scenario/fitBoxes.ts). Never off the screen, whatever its size.
export type Rect = { x: number; y: number; w: number; h: number };
const EDGE = 16;
const GAP = 12;

export function union(rects: readonly Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) - x, h: Math.max(...rects.map((r) => r.y + r.h)) - y };
}

const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// board: the room there is, short of an open panel. avoid: the board's own menu, tools and lists.
export function dock(card: { w: number; h: number }, board: Rect, view: { w: number; h: number }, avoid: readonly Rect[] = []): { x: number; y: number } {
  const inside = (x: number, y: number) => ({
    x: Math.max(EDGE, Math.min(x, view.w - card.w - EDGE)),
    y: Math.max(EDGE, Math.min(y, view.h - card.h - EDGE)),
  });
  const [left, right] = [board.x + EDGE, board.x + board.w - card.w - EDGE];
  const [top, bottom] = [board.y + EDGE, board.y + board.h - card.h - EDGE];
  // Down past each thing in the way on the right, then the other corners.
  const spots = [[right, top], ...avoid.map((a) => [right, a.y + a.h + GAP]).sort((a, b) => a[1] - b[1]), [right, bottom], [left, bottom], [left, top]].map(([x, y]) => inside(x, y));
  const over = (p: { x: number; y: number }) => avoid.filter((a) => hits({ ...p, ...card }, a)).length;
  return spots.find((p) => !over(p)) ?? spots.reduce((best, p) => (over(p) < over(best) ? p : best));
}
