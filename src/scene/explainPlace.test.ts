import { describe, expect, it } from "vitest";
import { placeCard, type Rect4, type Side } from "./explainPlace";

const bounds: Rect4 = { x: 8, y: 8, w: 374, h: 440 };
const size = { w: 200, h: 160 };
const SIDES: Side[] = ["right", "left", "below", "above"];
const inside = (p: { x: number; y: number }) =>
  p.x >= bounds.x && p.y >= bounds.y && p.x + size.w <= bounds.x + bounds.w && p.y + size.h <= bounds.y + bounds.h;

describe("placeCard", () => {
  it("takes the first side with room and grows from the edge facing the block", () => {
    const p = placeCard({ x: 40, y: 200, w: 60, h: 60 }, size, bounds, SIDES);
    expect(p).toMatchObject({ side: "right", x: 110, y: 150, originX: 0, originY: 80 });
  });

  it("moves to another side when the first has none", () => {
    expect(placeCard({ x: 300, y: 200, w: 60, h: 60 }, size, bounds, SIDES).side).toBe("left");
    expect(placeCard({ x: 160, y: 40, w: 60, h: 60 }, size, bounds, SIDES).side).toBe("below");
    expect(placeCard({ x: 160, y: 360, w: 60, h: 60 }, size, bounds, SIDES).side).toBe("above");
  });

  it("stays inside the bounds for a block at any corner, even with no free side", () => {
    for (const x of [-20, 150, 370]) {
      for (const y of [-20, 200, 440]) expect(inside(placeCard({ x, y, w: 60, h: 60 }, size, bounds, SIDES))).toBe(true);
    }
    expect(inside(placeCard({ x: 20, y: 20, w: 350, h: 400 }, size, bounds, SIDES))).toBe(true);
  });
});
