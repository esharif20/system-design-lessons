import { describe, expect, it } from "vitest";
import { listSlices } from "@/src/content/slices";
import { boxOf, isOutline, type El } from "@/src/whiteboard/outline";
import { graphToElements } from "@/src/whiteboard/palette";
import { readBack } from "@/src/whiteboard/read/readBack";
import type { CanvasElement } from "@/src/whiteboard/types";
import { flows, placeLabels, tagItems } from "./arrowLabels";
import { badgeItems } from "./badges";
import { fitBoxes } from "./fitBoxes";
import { openingView } from "./openingView";
import { arrowShape, beside, place, zoomBox, zoomLine, type Line, type Placeable, type Rect } from "./placement";
import { geoOf, readBackItems } from "./WhiteboardReadBack";

const word = (key: string, x: number, y: number, w = 40, more: Partial<Placeable> = {}): Placeable => ({ key, kind: "chip", forms: [{ text: "long", w: w * 2, h: 20 }, { text: "short", w, h: 20 }], spots: () => [[x, y]], ...more });

describe("place", () => {
  it("takes the first free spot, then a shorter form, then leaves the item out", () => {
    expect(place([word("a", 0, 0)], {}).get("a")).toMatchObject({ x: 0, y: 0, text: "long", form: 0 });
    expect(place([word("a", 0, 0)], { rects: [{ x: 60, y: 0, w: 10, h: 10 }] }).get("a")).toMatchObject({ text: "short", form: 1 });
    expect(place([word("a", 0, 0)], { rects: [{ x: 20, y: 0, w: 10, h: 10 }] }).has("a")).toBe(false);
  });
  it("gives every item its short form before any its long one", () => {
    const at = place([word("a", 0, 0), word("b", 50, 0)], {});
    expect(at.get("a")!.text).toBe("short");
    expect(at.get("b")!.text).toBe("long");
  });
  it("keeps off lines and their heads, and further from another's box than from its own", () => {
    const { lines } = arrowShape({ x: 0, y: 0, points: [[0, 0], [100, 0]] });
    expect(lines).toHaveLength(3);
    expect(place([word("a", 30, -10)], { lines }).size).toBe(0);
    expect(place([word("a", 70, -27, 25)], { lines: lines.slice(0, 1) }).size).toBe(1);
    expect(place([word("a", 70, -27, 25)], { lines }).size).toBe(0);
    const boxes = [{ key: "box", x: 0, y: 26, w: 80, h: 40 }];
    expect(place([word("a", 0, 0, 40, { near: 10, owner: "box" })], { boxes }).size).toBe(1);
    expect(place([word("a", 0, 0, 40, { near: 10 })], { boxes }).size).toBe(0);
  });
  it("keeps inside the view it is given", () => {
    expect(place([word("a", 70, 0)], {}, { x: 0, y: 0, w: 100, h: 100 }).size).toBe(0);
    expect(place([word("a", 55, 0)], {}, { x: 0, y: 0, w: 100, h: 100 }).get("a")!.text).toBe("short");
  });
  it("finds spots beside a line that runs any way", () => {
    for (const end of [[200, 0], [0, 200], [-150, 90], [120, -160]] as const) {
      const { path, lines } = arrowShape({ points: [[0, 0], end] });
      expect(place([{ key: "a", kind: "arrow", forms: [{ text: "x", w: 60, h: 20 }], spots: (s) => beside(path, s) }], { lines }).size).toBe(1);
    }
  });
});

// GH-123, acceptance 1. Measured here on its own terms, not with the engine's own checks: boxes by their
// edges, arrows and heads by points along every stroke.
const meets = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.01;
const onLine = (r: Rect, [x0, y0, x1, y1]: Line) => Array.from({ length: 401 }, (_, i) => i / 400).some((t) => { const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]; return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; });
function overlaps(texts: ReadonlyMap<string, Rect>, boxes: ReadonlyMap<string, Rect>, lines: readonly Line[]): string[] {
  const all = [...texts];
  return all.flatMap(([k, r], i) => [
    ...all.slice(i + 1).filter(([, o]) => meets(r, o)).map(([o]) => `${k} on ${o}`),
    ...[...boxes].filter(([, b]) => meets(r, b)).map(([b]) => `${k} on box ${b}`),
    ...lines.filter((l) => onLine(r, l)).map(() => `${k} on an arrow`),
  ]);
}

const SCREENS = [[390, 844], [1280, 720], [1440, 900], [2048, 1152]] as const;
const designs = listSlices().flatMap((s) => s.referenceSolutions.map((r) => [`${s.id} ${r.id}`, r.graph] as const));
// The zooms the board opens at: whole in the tour, at least half size in build mode, and the reveal alone
// or beside your own. Then what a person may pick.
function zooms(els: readonly El[], [width, height]: readonly [number, number]): number[] {
  const parts = els.filter(isOutline).map((e) => boxOf([e]));
  const whole = fitBoxes(parts, { width, height })!.zoom;
  const reveal = [0.1, 0.75].map((min) => openingView(boxOf(els), parts, width, height, min).zoom);
  return [...new Set([whole, Math.max(whole, 0.5), ...reveal, 1])];
}

it("covers all 12 problems", () => {
  expect(new Set(listSlices().map((s) => s.id.split(".")[1])).size).toBe(12);
});

const shown = { parts: 0, chips: 0, badges: 0, arrows: 0, labels: 0 };
describe.each(SCREENS)("no text overlaps anything at %d by %d", (width, height) => {
  it.each(designs)("%s", (_, graph) => {
    const els = graphToElements(graph) as unknown as El[];
    const outlines = new Map(els.filter(isOutline).map((e) => [(e.customData!.sdmPart as { of: string }).of, boxOf([e])]));
    const arrows = els.filter((e) => e.type === "arrow");
    const ops = [...new Set(graph.edges.flatMap((e) => e.ops ?? []))].map((name) => ({ name, kind: "read" as const }));
    const marks = readBack(els as unknown as CanvasElement[], graph, ops);
    const geo = geoOf(els as never);
    for (const z of zooms(els, [width, height])) {
      const boxes = new Map([...outlines].map(([k, b]) => [k, zoomBox(b, z)]));
      const lines = arrows.flatMap((a) => arrowShape(a).lines).map((l) => zoomLine(l, z));
      // Tour and build mode: every box busy, one of them over its limit, with "What I understood" open.
      const mains = new Map([...outlines].map(([k, b]) => [`el_${k}`, b]));
      const badges = badgeItems([...boxes].map(([k, group], i) => ({ key: `badge:${k}`, owner: `el_${k}`, group, text: i === 1 ? "140%" : `${10 + i}%`, warn: i === 1, busy: i === 1 ? 1.4 : i / 20 })));
      const board = place([...badges, ...readBackItems(marks, geo, mains, z)], { boxes: [...mains].map(([key, b]) => ({ key, ...zoomBox(b, z) })), lines });
      expect(overlaps(board, boxes, lines), `board at ${z}`).toEqual([]);
      // The reveal.
      const drawn = flows(graph, ops.map((o) => o.name)).map((f) => ({ key: f.key, flow: f, ...arrowShape(arrows.find((a) => a.id === `ar_${f.edgeIds[0]}`)!) }));
      const keyed = [...boxes].map(([key, b]) => ({ key, ...b }));
      const { labels } = placeLabels(drawn, { boxes: keyed }, z);
      const words = labels.filter((l) => l.kind === "label");
      expect(overlaps(new Map(words.map((l) => [l.key, l])), boxes, lines), `reveal at ${z}`).toEqual([]);
      // The same with every other box outlined and tagged by the review.
      const room = keyed.map((b, i) => (i % 2 ? { key: b.key, ...zoomBox({ x: b.x / z - 11, y: b.y / z - 11, w: b.w / z + 22, h: b.h / z + 22 }, z) } : b));
      const tagged = placeLabels(drawn, { boxes: room }, z, tagItems(room.filter((_, i) => i % 2)));
      const texts = new Map<string, Rect>([...tagged.others, ...tagged.labels.filter((l) => l.kind === "label").map((l) => [l.key, l] as const)]);
      expect(overlaps(texts, new Map(room.map((b) => [b.key, b])), lines), `reviewed at ${z}`).toEqual([]);
      // Hiding everything would pass the above, so count what a person sees at a readable size.
      if (z >= 0.6) {
        shown.parts += boxes.size; shown.arrows += drawn.length; shown.labels += words.length;
        shown.badges += badges.filter((b) => board.has(b.key)).length;
        shown.chips += marks.filter((m) => m.kind === "node" && board.has(`chip:${m.elementId}`)).length;
      }
    }
  });
});
it("still shows nearly every badge, chip and label at 60% and up", () => {
  expect(shown.badges / shown.parts).toBeGreaterThan(0.99);
  expect(shown.chips / shown.parts).toBeGreaterThan(0.96);
  expect(shown.labels / shown.arrows).toBeGreaterThan(0.92);
});
// Placed again when a pan comes to rest: nothing may be cut off, and what still fits must not jump.
describe("a board that moved", () => {
  const item = (key: string, ...xs: number[]) => ({ key, kind: "chip" as const, forms: [{ text: key, w: 20, h: 10 }], spots: () => xs.map((x) => [x, 0] as const) });
  const view = (x: number) => ({ x, y: 0, w: 100, h: 100 });
  it("places nothing across the edge", () => {
    expect(place([item("a", 90, 70)], {}, view(0)).get("a")!.x).toBe(70);
    expect(place([item("a", 90)], {}, view(0)).size).toBe(0);
  });
  it("leaves a label where it was while it fits, and moves it when it does not", () => {
    const last = place([item("a", 90, 70)], {}, view(0));
    expect(place([item("a", 90, 70)], {}, view(20), last).get("a")!.x).toBe(70); // 90 is free now, and better
    expect(place([item("a", 90, 70)], {}, view(80), last).get("a")!.x).toBe(90);
    expect(place([item("a", 30)], {}, view(0), last).get("a")!.x).toBe(30); // its box has moved away
  });
});
