// GH-117: the busy badge of each box, as placement.ts takes it.
import { around, type Placeable, type Rect } from "./placement";

// `group`: the box's whole drawing, in screen pixels without the pan.
export type BadgeIn = { key: string; owner: string; group: Rect; text: string; warn: boolean; busy: number };

const FULL = 22; // a full badge's height; a small one has no gauge
export const isFull = (s: { h: number }) => s.h === FULL;

// The busiest first: that is the one worth a full badge when there is room for few. A box whose badge
// has no free spot at this zoom is outlined instead, and the number waits for a closer look.
export function badgeItems(badges: readonly BadgeIn[]): Placeable[] {
  return [...badges].sort((p, q) => q.busy - p.busy).map((b) => {
    const full = { text: b.text, w: 58 + b.text.length * 7.5 + (b.warn ? 20 : 0), h: FULL };
    const small = { text: b.text, w: 10 + b.text.length * 6.5, h: 15 };
    return {
      key: b.key, kind: "badge", owner: b.owner, priority: 2,
      // A badge wider than its box reads as a neighbour's, so a small box gets a small one.
      forms: b.group.w >= full.w ? [full, small] : [small],
      spots: (size) => around(b.group, size, isFull(size) ? 6 : 3, ["above", "below"], "right"),
    };
  });
}
