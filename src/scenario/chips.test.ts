import { describe, expect, it } from "vitest";
import { placeChips, type ChipIn } from "./chips";

const box = (x: number, y: number) => ({ x, y, w: 92, h: 52 });
const apart = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => Math.abs(a.x - b.x) * 2 >= a.w + b.w || Math.abs(a.y - b.y) * 2 >= a.h + b.h;
const middle = (b: ReturnType<typeof box>) => ({ ...b, x: b.x + b.w / 2, y: b.y + b.h / 2 });

describe("the labels of What I understood (GH-121)", () => {
  it("puts a label under its box, and an arrow's on its middle, where there is room", () => {
    const at = placeChips([{ key: "a", text: "Client", box: box(0, 0) }, { key: "e", text: "every request", line: [92, 26, 400, 26] }], [box(0, 0), box(400, 0)]);
    expect(at.get("a")).toMatchObject({ text: "Client", x: 46, y: 68 });
    expect(at.get("e")).toMatchObject({ x: 246, y: 26 });
  });
  it("keeps labels off each other, off the boxes and off the badges on a small drawing", () => {
    const boxes = { lb: box(0, 60), app: box(140, 20), cache: box(290, -60), queue: box(290, 30), db: box(290, 120) };
    const badges = [{ x: 350, y: 100, w: 32, h: 15 }];
    const chips: ChipIn[] = [
      ...Object.entries(boxes).map(([key, b]) => ({ key, text: "App server (Go) · ×6 instances", box: b })),
      { key: "e1", text: "every request", line: [92, 86, 140, 46] },
      { key: "e2", text: "every request · on a cache miss", line: [232, 60, 290, 130] },
    ];
    const taken = [...Object.values(boxes), ...badges];
    const at = placeChips(chips, Object.values(boxes), badges);
    expect(at.size).toBeGreaterThanOrEqual(4);
    const all = [...at.values()];
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) expect(apart(a, b), `${a.text} and ${b.text}`).toBe(true);
      for (const b of taken) expect(apart(a, middle(b)), `${a.text} and a box`).toBe(true);
    });
  });
  it("never puts a label where it would read as another box's", () => {
    // One box over another, with a label's room between them: neither uses it.
    const [upper, lower] = [box(0, 0), box(0, 86)];
    const at = placeChips([{ key: "lower", text: "App server", box: lower }, { key: "upper", text: "Database", box: upper }], [upper, lower]);
    expect(at.get("lower")!.y).toBeGreaterThan(lower.y + lower.h);
    expect(at.get("upper")!.y).not.toBe(upper.y + upper.h + 16);
  });
  it("gives every part its short name before any its long one", () => {
    const [a, b] = [box(0, 0), box(120, 0)];
    const at = placeChips([{ key: "a", text: "API gateway (Kong) · ×2 instances", box: a }, { key: "b", text: "Cache (Redis)", box: b }], [a, b]);
    expect(at.get("b")).toMatchObject({ x: 166, y: 68 });
    expect(at.has("a")).toBe(true);
  });
  it("leaves out a label that has no room at all", () => {
    const wall = [{ x: -500, y: -500, w: 1000, h: 1000 }];
    expect(placeChips([{ key: "a", text: "Cache (Redis)", box: box(0, 0) }, { key: "e", text: "every request", line: [0, 0, 90, 0] }], wall).size).toBe(0);
  });
});
