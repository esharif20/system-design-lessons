import { describe, expect, it } from "vitest";
import { listSlices } from "@/src/content/slices";
import { boxOf, isOutline, type El } from "@/src/whiteboard/outline";
import { graphToElements } from "@/src/whiteboard/palette";
import { openingView } from "./openingView";

const drawings = listSlices().flatMap((s) => s.referenceSolutions.map((r) => [`${s.id} ${r.id}`, graphToElements(r.graph, { labels: true }) as unknown as El[]] as const));

describe.each([[390, 560], [390, 700], [700, 700], [1100, 760]])("a reference opened in %d by %d", (width, height) => {
  it.each(drawings)("%s starts at its first box, with no gap above", (_, els) => {
    const parts = els.filter(isOutline).map((e) => boxOf([e]));
    const all = boxOf(els);
    const v = openingView(all, parts, width, height, 0.75);
    const at = parts.map((p) => ({ x: (p.x + v.scrollX) * v.zoom, y: (p.y + v.scrollY) * v.zoom, w: p.w * v.zoom, h: p.h * v.zoom }));
    const first = at.reduce((a, p) => (p.x < a.x ? p : a));
    expect(first.x).toBeGreaterThanOrEqual(0);
    expect(first.x + first.w).toBeLessThanOrEqual(width);
    expect(first.y).toBeGreaterThanOrEqual(59);
    expect(first.y + first.h).toBeLessThanOrEqual(height - 23);
    const whole = all.w * v.zoom <= width && all.h * v.zoom <= height - 80;
    const seen = at.filter((p) => p.x + p.w / 2 < width && p.y + p.h > 0);
    if (!whole) expect(Math.min(...seen.map((p) => p.y))).toBeLessThanOrEqual(width < 640 ? 77 : 61);
  });
});
