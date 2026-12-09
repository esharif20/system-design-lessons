import { describe, expect, it } from "vitest";
import { CELL_H, CELL_W, CELL_Z, boundsOf, ellipseRadii, pointAt, prism, project, route, topFaceMatrix, track, union } from "./iso";

describe("project", () => {
  it("is 2:1 dimetric: x runs down-right, y down-left, z straight up", () => {
    expect(project(0, 0)).toEqual([0, 0]);
    expect(project(1, 0)).toEqual([CELL_W, CELL_H]);
    expect(project(0, 1)).toEqual([-CELL_W, CELL_H]);
    expect(project(0, 0, 1)).toEqual([0, -CELL_Z]);
    expect(CELL_W / CELL_H).toBe(2);
  });

  it("is linear, so interpolating projected points equals projecting interpolated ones", () => {
    const [a, b] = [project(1, 2, 0.5), project(5, -1, 0.5)];
    const mid = project(3, 0.5, 0.5);
    expect([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).toEqual(mid);
  });
});

describe("prism", () => {
  it("chamfers the top: the top face is inset by c and sits at full height", () => {
    const f = prism(0, 0, 2, 2, 1, 0.1);
    expect(f.top[0]).toEqual(project(0.1, 0.1, 1));
    expect(f.top[2]).toEqual(project(1.9, 1.9, 1));
    expect(f.left[3]).toEqual(project(0, 2, 0.9)); // sides stop at h - c
  });

  it("with no chamfer the outline spans the footprint and the height", () => {
    const b = boundsOf(prism(0, 0, 2, 2, 1).outline);
    expect(b.w).toBeCloseTo(4 * CELL_W);
    expect(b.h).toBeCloseTo(4 * CELL_H + CELL_Z);
  });
});

describe("route", () => {
  it("goes along the longer axis first, then turns once", () => {
    const pts = route([0, 0], [6, 2], 0, 0);
    expect(pts).toEqual([[0, 0], [6, 0], [6, 2]]);
  });

  it("is straight when the two points share a row, and trims both ends", () => {
    const pts = route([0, 4], [10, 4], 1, 1.5);
    expect(pts).toEqual([[1, 4], [8.5, 4]]);
  });

  it("shifts parallel links sideways", () => {
    expect(route([0, 4], [10, 4], 0, 0, 0.5)).toEqual([[0, 4.5], [10, 4.5]]);
    expect(route([7, 4], [7, -3], 0, 0, -0.45)).toEqual([[6.55, 4], [6.55, -3]]);
  });
});

describe("track", () => {
  it("measures the polyline and finds points by distance", () => {
    const t = track([[0, 0], [2, 0], [2, 2]]);
    const leg = Math.hypot(2 * CELL_W, 2 * CELL_H);
    expect(t.length).toBeCloseTo(leg * 2);
    expect(pointAt(t, 0)).toEqual(project(0, 0));
    expect(pointAt(t, leg)).toEqual(project(2, 0));
    const [x, y] = pointAt(t, leg * 1.5);
    expect(x).toBeCloseTo(project(2, 1)[0]);
    expect(y).toBeCloseTo(project(2, 1)[1]);
    expect(pointAt(t, 1e9)).toEqual(project(2, 2)); // clamped to the end
  });
});

describe("helpers", () => {
  it("a floor circle projects to a 2:1 ellipse", () => {
    const [rx, ry] = ellipseRadii(1);
    expect(rx / ry).toBeCloseTo(2);
  });

  it("the top-face matrix maps the icon's corners onto the floor cells", () => {
    const m = topFaceMatrix(1, 1, 0, 2).match(/[-\d.]+/g)!.map(Number);
    const apply = (u: number, v: number) => [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]];
    expect(apply(0, 0)).toEqual(project(0, 0));
    expect(apply(24, 0)[0]).toBeCloseTo(project(2, 0)[0], 0);
    expect(apply(24, 24)[1]).toBeCloseTo(project(2, 2)[1], 0);
  });

  it("union covers every box", () => {
    expect(union([{ x: 0, y: 0, w: 1, h: 1 }, { x: 3, y: -2, w: 1, h: 1 }])).toEqual({ x: 0, y: -2, w: 4, h: 3 });
  });
});
