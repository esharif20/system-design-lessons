import { describe, expect, it } from "vitest";
import { badgeItems, isFull } from "./badges";
import { place, zoomBox, type Rect } from "./placement";

const box = (x: number, y: number): Rect => ({ x, y, w: 168, h: 96 });
// Four columns of three, as close as the drawn designs put them.
const grid = [0, 1, 2, 3].flatMap((c) => [0, 1, 2].map((r) => box(c * 250, r * 130)));
const put = (groups: readonly Rect[], walls: readonly Rect[] = []) =>
  place(badgeItems(groups.map((group, i) => ({ key: `b${i}`, owner: `${i}`, group, text: "40%", warn: i === 5, busy: i === 5 ? 1.4 : 0.1 * i }))), { boxes: groups.map((g, i) => ({ key: `${i}`, ...g })), rects: walls });
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("busy badges", () => {
  it.each([0.15, 0.25, 0.35, 0.5, 0.75, 1, 1.5])("cover no box and no other badge at zoom %f", (zoom) => {
    const groups = grid.map((g) => zoomBox(g, zoom));
    const drawn = [...put(groups).values()];
    for (const s of drawn) {
      for (const g of groups) expect(meets(s, g)).toBe(false);
      for (const o of drawn) if (o !== s) expect(meets(s, o)).toBe(false);
    }
    if (zoom >= 0.5) expect(drawn).toHaveLength(grid.length);
  });
  it("sit above their box's right corner when there is room", () => {
    const s = put([box(0, 0)]).get("b0")!;
    expect(isFull(s)).toBe(true);
    expect(s.y + s.h).toBe(-6);
    expect(s.x + s.w).toBe(168);
  });
  it("go to the busiest box when only one fits", () => {
    const pair = [{ x: 0, y: 0, w: 40, h: 40 }, { x: 0, y: 62, w: 40, h: 40 }];
    const walls = [{ x: -400, y: -300, w: 398, h: 700 }, { x: 42, y: -300, w: 400, h: 700 }, { x: 0, y: -300, w: 40, h: 299 }, { x: 0, y: 103, w: 40, h: 300 }];
    const at = put(pair, walls);
    expect(isFull(at.get("b1")!)).toBe(false);
    expect(at.has("b0")).toBe(false);
  });
});
