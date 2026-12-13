import { describe, expect, it } from "vitest";
import { fitBoxes, makeRoom, type Rect } from "./fitBoxes";

const boxes = [{ x: 0, y: 265, w: 168, h: 94 }, { x: 1122, y: 0, w: 168, h: 94 }, { x: 546, y: 508, w: 168, h: 94 }];
const around = (bs: readonly Rect[], v: { scrollX: number; scrollY: number; zoom: number }) => {
  const r = bs.map((b) => ({ x: (b.x + v.scrollX) * v.zoom, y: (b.y + v.scrollY) * v.zoom, x1: (b.x + b.w + v.scrollX) * v.zoom, y1: (b.y + b.h + v.scrollY) * v.zoom }));
  return { x: Math.min(...r.map((b) => b.x)), y: Math.min(...r.map((b) => b.y)), x1: Math.max(...r.map((b) => b.x1)), y1: Math.max(...r.map((b) => b.y1)) };
};
const toolbar = (w: number) => ({ x: w / 2 - 163, y: 16, w: 326, h: 45 });

describe("the view that frames the drawing (GH-121, GH-123)", () => {
  it.each([
    ["the tour at 1440", 1340, 774, [toolbar(1340), { x: 1004, y: 72, w: 320, h: 300 }]],
    ["the tour at 1280", 1180, 774, [toolbar(1180), { x: 844, y: 72, w: 320, h: 300 }]],
    ["the tour at 2048", 1948, 900, [toolbar(1948), { x: 1612, y: 72, w: 320, h: 300 }, { x: 12, y: 64, w: 448, h: 100 }]],
    ["its panel open", 1180, 774, [toolbar(1180), { x: 860, y: 0, w: 320, h: 774 }, { x: 524, y: 72, w: 320, h: 300 }]],
    ["its results open", 1340, 510, [toolbar(1340), { x: 1004, y: 72, w: 320, h: 300 }]],
    ["a phone", 390, 440, []],
    ["a phone with its sheet up", 390, 395, [{ x: 0, y: 150, w: 390, h: 245 }]],
  ])("keeps every box on the board and clear of what lies over it: %s", (_, width, height, covers) => {
    const d = around(boxes, fitBoxes(boxes, { width, height }, covers)!);
    for (const edge of [d.x, d.y, width - d.x1, height - d.y1]) expect(edge).toBeGreaterThanOrEqual(20);
    for (const c of covers) expect(d.x < c.x + c.w && c.x < d.x1 && d.y < c.y + c.h && c.y < d.y1).toBe(false);
  });
  it("puts the drawing in the middle of the space left to it", () => {
    const d = around(boxes, fitBoxes(boxes, { width: 1400, height: 800 }, [{ x: 1000, y: 0, w: 400, h: 800 }])!);
    expect((d.x + d.x1) / 2).toBeCloseTo((1000 - 12) / 2, 0);
    expect((d.y + d.y1) / 2).toBeCloseTo(398, 0);
  });
  it("enlarges a small drawing only a little, and needs something to show and somewhere to show it", () => {
    expect(fitBoxes([boxes[0]], { width: 1340, height: 774 })!.zoom).toBe(1.25);
    expect(fitBoxes([], { width: 1340, height: 774 })).toBeNull();
    expect(fitBoxes(boxes, { width: 0, height: 774 })).toBeNull();
  });
  it("folds the list of paths first, then the results, and never what was just opened", () => {
    const now = { asked: false, narrower: false };
    expect(makeRoom({ withList: 0.5, without: 0.6 }, 0.4, now)).toEqual({ list: true, results: true });
    expect(makeRoom({ withList: 0.3, without: 0.6 }, 0.4, { ...now, narrower: true })).toEqual({ list: false, results: true });
    expect(makeRoom({ withList: 0.2, without: 0.3 }, 0.4, { ...now, narrower: true })).toEqual({ list: false, results: false });
    expect(makeRoom({ withList: 0.2, without: 0.3 }, 0.4, now)).toEqual({ list: false, results: true });
    expect(makeRoom({ withList: 0.2, without: 0.3 }, 0.4, { ...now, asked: true })).toEqual({ list: true, results: false });
  });
  it("still shows the drawing when the whole board is covered", () => {
    expect(fitBoxes(boxes, { width: 1340, height: 774 }, [{ x: 0, y: 0, w: 1340, h: 774 }])!.zoom).toBeGreaterThan(0.5);
  });
});
