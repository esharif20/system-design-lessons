import { describe, expect, it } from "vitest";
import { placeBadges, type BadgeIn } from "./badges";
import type { Box } from "./board";

const box = (x: number, y: number): Box => ({ x, y, w: 168, h: 96 });
// Four columns of three, as close as the drawn designs put them.
const grid = [0, 1, 2, 3].flatMap((c) => [0, 1, 2].map((r) => box(c * 250, r * 130)));
const badges = (boxes: Box[]): BadgeIn[] => boxes.map((group, i) => ({ key: `b${i}`, group, chars: 3, warn: i === 5, busy: i === 5 ? 1.4 : 0.1 * i }));
const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("busy badges", () => {
  it.each([0.15, 0.25, 0.35, 0.5, 0.75, 1, 1.5])("cover no box and no other badge at zoom %f", (zoom) => {
    const spots = [...placeBadges(badges(grid), grid, zoom).values()];
    expect(spots).toHaveLength(grid.length);
    const drawn = spots.filter((s) => s.kind !== "ring");
    for (const s of drawn) {
      for (const g of grid) expect(meets(s, { x: g.x * zoom, y: g.y * zoom, w: g.w * zoom, h: g.h * zoom })).toBe(false);
      for (const o of drawn) if (o !== s) expect(meets(s, o)).toBe(false);
    }
  });
  it("sit above their box's right corner when there is room", () => {
    const [s] = placeBadges(badges([box(0, 0)]), [box(0, 0)], 1).values();
    expect(s).toMatchObject({ kind: "full", h: 22, y: -28 });
    expect(s.x + s.w).toBe(168);
  });
  it("give the busiest box the badge when only one fits, and outline the other", () => {
    const pair: Box[] = [{ x: 0, y: 0, w: 40, h: 40 }, { x: 0, y: 60, w: 40, h: 40 }];
    const walls: Box[] = [{ x: -400, y: -300, w: 400, h: 700 }, { x: 40, y: -300, w: 400, h: 700 }, { x: 0, y: -300, w: 40, h: 299 }, { x: 0, y: 101, w: 40, h: 300 }];
    const spots = placeBadges(badges(pair), [...pair, ...walls], 1);
    expect(spots.get("b1")!.kind).toBe("small");
    expect(spots.get("b0")!.kind).toBe("ring");
  });
});
