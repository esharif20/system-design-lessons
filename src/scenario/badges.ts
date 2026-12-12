// GH-117: where each busy badge sits, so it never covers a box, its own or another, nor another badge.
// Works in screen pixels without the pan, so badges hold still while the board is dragged.
import type { Box } from "./board";

export type BadgeIn = { key: string; group: Box; chars: number; warn: boolean; busy: number };
// `small` drops the gauge. `ring`: no free spot at this zoom, so the box is outlined and the number
// waits for a closer look.
export type BadgeSpot = { key: string; kind: "full" | "small" | "ring"; x: number; y: number; w: number; h: number };

const GAP = 6;
const sizeOf = (b: BadgeIn, kind: "full" | "small") => (kind === "full" ? { w: 58 + b.chars * 7.5 + (b.warn ? 20 : 0), h: 22 } : { w: 10 + b.chars * 6.5, h: 15 });
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function placeBadges(badges: readonly BadgeIn[], groups: readonly Box[], zoom: number): Map<string, BadgeSpot> {
  const onScreen = (g: Box): Box => ({ x: g.x * zoom, y: g.y * zoom, w: g.w * zoom, h: g.h * zoom });
  const taken = groups.map(onScreen);
  const out = new Map<string, BadgeSpot>();
  // The busiest first: that is the one worth a full badge when there is room for few.
  for (const b of [...badges].sort((p, q) => q.busy - p.busy)) {
    const g = onScreen(b.group);
    const find = (kind: "full" | "small"): BadgeSpot | undefined => {
      const { w, h } = sizeOf(b, kind);
      const gap = kind === "full" ? GAP : 2;
      const [right, left, mid] = [g.x + g.w - w, g.x, g.x + (g.w - w) / 2];
      const [above, below] = [g.y - h - gap, g.y + g.h + gap];
      const spots = [[right, above], [left, above], [mid, above], [right, below], [left, below], [mid, below], [g.x + g.w + gap, g.y + (g.h - h) / 2], [g.x - w - gap, g.y + (g.h - h) / 2]];
      const free = spots.find(([x, y]) => !taken.some((t) => hits({ x, y, w, h }, t)));
      return free && { key: b.key, kind, x: free[0], y: free[1], w, h };
    };
    // A badge wider than its box reads as a neighbour's, so a small box gets a small one.
    const spot = (g.w >= sizeOf(b, "full").w ? find("full") : undefined) ?? find("small");
    if (spot) taken.push(spot);
    out.set(b.key, spot ?? { key: b.key, kind: "ring", ...g });
  }
  return out;
}
