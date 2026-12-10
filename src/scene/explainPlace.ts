// Where a hover label or card goes: beside its block on the first side with room, always inside
// the bounds. Pure, so the edges are tested without a browser.
export type Rect4 = { x: number; y: number; w: number; h: number };
export type Side = "above" | "below" | "left" | "right";
export type Placed = { x: number; y: number; side: Side; originX: number; originY: number };

const GAP = 10;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

export function placeCard(anchor: Rect4, size: { w: number; h: number }, bounds: Rect4, sides: Side[]): Placed {
  const room: Record<Side, number> = {
    right: bounds.x + bounds.w - (anchor.x + anchor.w) - GAP - size.w,
    left: anchor.x - bounds.x - GAP - size.w,
    below: bounds.y + bounds.h - (anchor.y + anchor.h) - GAP - size.h,
    above: anchor.y - bounds.y - GAP - size.h,
  };
  // No side has room: take the least cramped and overlap the block rather than leave the bounds.
  const side = sides.find((s) => room[s] >= 0) ?? sides.reduce((a, b) => (room[b] > room[a] ? b : a));
  const cx = anchor.x + anchor.w / 2, cy = anchor.y + anchor.h / 2;
  const raw = {
    right: [anchor.x + anchor.w + GAP, cy - size.h / 2],
    left: [anchor.x - GAP - size.w, cy - size.h / 2],
    below: [cx - size.w / 2, anchor.y + anchor.h + GAP],
    above: [cx - size.w / 2, anchor.y - GAP - size.h],
  }[side];
  const x = Math.round(clamp(raw[0], bounds.x, bounds.x + bounds.w - size.w));
  const y = Math.round(clamp(raw[1], bounds.y, bounds.y + bounds.h - size.h));
  // The card grows from the point of its edge nearest the block's centre.
  return { x, y, side, originX: clamp(cx - x, 0, size.w), originY: clamp(cy - y, 0, size.h) };
}
