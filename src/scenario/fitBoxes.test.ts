import { describe, expect, it } from "vitest";
import { fitBoxes } from "./fitBoxes";

const boxes = [{ x: 0, y: 265, w: 168, h: 94 }, { x: 1122, y: 0, w: 168, h: 94 }, { x: 546, y: 508, w: 168, h: 94 }];
describe("the view that shows a step's boxes (GH-121)", () => {
  it.each([[1340, 774, 0, 0], [1180, 774, 320, 0], [1340, 500, 708, 0], [390, 440, 0, 0], [390, 395, 0, 245]])("keeps every box on a %i by %i board, clear of %i at the right and %i below", (width, height, right, bottom) => {
    const v = fitBoxes(boxes, { width, height }, { right, bottom })!;
    for (const b of boxes) {
      const [x, y] = [(b.x + v.scrollX) * v.zoom, (b.y + v.scrollY) * v.zoom];
      expect(x).toBeGreaterThanOrEqual(20);
      expect(y).toBeGreaterThanOrEqual(20);
      expect(x + b.w * v.zoom).toBeLessThanOrEqual(width - right - 20);
      expect(y + b.h * v.zoom).toBeLessThanOrEqual(height - bottom - 20);
    }
  });
  it("never enlarges the drawing, and needs something to show and somewhere to show it", () => {
    expect(fitBoxes([boxes[0]], { width: 1340, height: 774 })!.zoom).toBe(1);
    expect(fitBoxes([], { width: 1340, height: 774 })).toBeNull();
    expect(fitBoxes(boxes, { width: 0, height: 774 })).toBeNull();
  });
});
