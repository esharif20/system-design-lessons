import { describe, expect, it } from "vitest";
import { COMPONENT_TYPES } from "@/src/contracts/components";
import { createComponentGroup, mainId, SIZE, type Skeleton } from "./kit";

type Part = Skeleton & { x: number; y: number; width: number; height: number; points?: [number, number][]; strokeWidth: number; label?: { verticalAlign: string } };
type Box = { x0: number; y0: number; x1: number; y1: number };

const PAD = 5; // Excalidraw's gap between a container and its bound text
const LINES = 40; // two lines of 16px text

// The most room a label can take: as wide as Excalidraw lets bound text grow, two lines high.
function labelBox(main: Part): Box {
  const diamond = main.type === "diamond";
  const w = (diamond ? main.width / 2 : main.width) - 2 * PAD;
  const x0 = main.x + (main.width - w) / 2;
  const y0 = main.label!.verticalAlign === "bottom" ? main.y + main.height - PAD - LINES : main.y + (main.height - LINES) / 2;
  return { x0, y0, x1: x0 + w, y1: y0 + LINES };
}

// Whether the segment a-b reaches inside the box (Liang-Barsky).
function crosses([ax, ay]: [number, number], [bx, by]: [number, number], b: Box): boolean {
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[ax - bx, ax - b.x0], [bx - ax, b.x1 - ax], [ay - by, ay - b.y0], [by - ay, b.y1 - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  return t0 <= t1;
}

describe.each(COMPONENT_TYPES)("%s", (type) => {
  const group = createComponentGroup(type, 0, 0, "n") as Part[];
  const at = group.findIndex((e) => e.id === mainId("n"));

  it("keeps the marks drawn over it off its label", () => {
    const box = labelBox(group[at]);
    const over = group.slice(at + 1).filter((e) =>
      e.points!.slice(1).some((p, i) => {
        const [ax, ay] = e.points![i];
        const half = e.strokeWidth / 2;
        return crosses([e.x + ax, e.y + ay], [e.x + p[0], e.y + p[1]], { x0: box.x0 - half, y0: box.y0 - half, x1: box.x1 + half, y1: box.y1 + half });
      }),
    );
    expect(over.map((e) => e.id)).toEqual([]);
  });

  // A dropped part is centred on the pointer by SIZE, and a reference lays parts out in 184 by 112 cells.
  it("is drawn within its declared size", () => {
    const ring = group[0];
    expect(ring.width).toBeLessThanOrEqual(SIZE[type].w + 0.5);
    expect(ring.height).toBeLessThanOrEqual(SIZE[type].h + 0.5);
    expect(SIZE[type].w).toBeLessThanOrEqual(184);
  });
});
