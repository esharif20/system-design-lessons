// Camera, label collisions, packet rates and tones.
import { describe, expect, it } from "vitest";
import { fit, toScreen } from "./camera";
import { collide } from "./overlay";
import { burstSize, visualRate } from "./packets";
import { INK, OP_COLOUR, TONES, contrast, oklchToHex } from "./tones";

describe("camera", () => {
  it("frames the boxes at the stage's aspect ratio with room for labels", () => {
    const vb = fit([{ x: 0, y: 0, w: 400, h: 100 }], 16 / 10);
    expect(vb.w / vb.h).toBeCloseTo(1.6);
    expect(vb.x).toBeLessThan(0);
    expect(vb.y).toBeLessThan(-50); // extra headroom above for pills
    expect(vb.x + vb.w).toBeGreaterThan(400);
  });

  it("never zooms in closer than the minimum width", () => {
    expect(fit([{ x: 0, y: 0, w: 10, h: 10 }], 1).w).toBeGreaterThanOrEqual(340);
  });

  it("maps scene points to stage pixels (xMidYMid meet)", () => {
    const vb = { x: -100, y: -50, w: 200, h: 100 };
    expect(toScreen(vb, 400, 200, [0, 0])).toEqual([200, 100]);
    expect(toScreen(vb, 400, 400, [-100, -50])).toEqual([0, 100]); // letterboxed vertically
  });
});

describe("labels", () => {
  it("the lower-priority of two overlapping labels collapses", () => {
    const out = collide([
      { id: "a", x: 0, y: 0, w: 100, h: 20, priority: 1 },
      { id: "b", x: 50, y: 10, w: 100, h: 20, priority: 3 },
      { id: "c", x: 400, y: 0, w: 100, h: 20, priority: 0 },
    ]);
    expect([...out.collapsed]).toEqual(["a"]);
  });

  it("a label that can move tries its other spots before it collapses", () => {
    const out = collide([
      { id: "name", x: 0, y: 0, w: 100, h: 20, priority: 14 },
      { id: "tag", x: 40, y: 5, w: 50, h: 20, priority: 3, alts: [{ dx: 0, dy: 10 }, { dx: 120, dy: 0 }] },
    ]);
    expect(out.collapsed.size).toBe(0);
    expect(out.moved.get("tag")).toBe(1); // the first alternative still overlaps; the second is clear
  });
});

describe("packets", () => {
  it("visual rate is clamp(1, 10, log10(per second))", () => {
    expect(visualRate(0)).toBe(1);
    expect(visualRate(5820)).toBeCloseTo(Math.log10(5820));
    expect(visualRate(1e12)).toBe(10);
  });

  it("a fan-out event draws at most 12 copies", () => {
    expect(burstSize(75)).toBe(12);
    expect(burstSize(1_000_000)).toBe(12);
    expect(burstSize(3)).toBe(3);
    expect(burstSize()).toBe(1);
  });
});

describe("tones", () => {
  it("converts OKLCH to sRGB", () => {
    expect(oklchToHex([1, 0, 0])).toBe("#ffffff");
    expect(oklchToHex([0, 0, 0])).toBe("#000000");
    expect(oklchToHex([0.6279, 0.2577, 29.23])).toBe("#ff0000");
  });

  it("faces step down in lightness and keep ink outlines readable (measured)", () => {
    for (const f of Object.values(TONES)) {
      expect(contrast(INK, f.top)).toBeGreaterThan(contrast(INK, f.left));
      expect(contrast(INK, f.left)).toBeGreaterThan(contrast(INK, f.right));
      expect(contrast(INK, f.right)).toBeGreaterThan(7);
    }
  });

  it("packets stand out from the faces they cross (3:1 non-text contrast)", () => {
    for (const op of ["read", "write", "fanout"] as const) expect(contrast(OP_COLOUR[op], "#fcfdff")).toBeGreaterThanOrEqual(3);
  });
});
