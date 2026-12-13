// GH-121: where each "What I understood" label sits, so none covers a box, a busy badge or another
// label, or sits so near another box that it reads as that one's. Works in screen pixels without the
// pan, as the badges do (badges.ts).
import type { Box } from "./board";

// `box`: what a part's label belongs to. `line`: the two ends of an arrow's, which it slides along.
export type ChipIn = { key: string; text: string } & ({ box: Box } | { line: readonly [number, number, number, number] });
export type ChipSpot = { text: string; x: number; y: number; w: number; h: number }; // x, y: the middle

const H = 20;
const GAP = 6;
const NEAR = 10; // closer than this to another box, a label looks like it belongs there
const widthOf = (text: string) => 20 + text.length * 5.6;
const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const rect = (s: ChipSpot, by = 0): Box => ({ x: s.x - s.w / 2 - by, y: s.y - s.h / 2 - by, w: s.w + 2 * by, h: s.h + 2 * by });
const same = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const ALONG = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8];

// Every part gets its short name first, then more of its label where that fits, so a long one never
// takes a neighbour's place. One with no free spot at this zoom waits for a closer look: a box has its
// own name on it, and the paths are listed beside the board.
export function placeChips(chips: readonly ChipIn[], boxes: readonly Box[], badges: readonly Box[] = []): Map<string, ChipSpot> {
  const out = new Map<string, ChipSpot>();
  const free = (key: string, s: ChipSpot) => !boxes.some((b) => hits(rect(s), b)) && !badges.some((b) => hits(rect(s), b)) && ![...out].some(([k, o]) => k !== key && hits(rect(s), rect(o)));
  const parts = chips.flatMap((c) => ("box" in c ? [c] : []));
  const shorter = (text: string) => [text.split(" · ")[0].replace(/ \(.*\)$/, ""), text.split(" · ")[0], text];
  for (const size of [0, 1, 2]) {
    for (const c of parts) {
      if (size && !out.has(c.key)) continue;
      const text = shorter(c.text)[size];
      const { x, y, w, h } = c.box;
      const cw = widthOf(text);
      const [below, above] = [y + h + GAP + H / 2, y - GAP - H / 2];
      const at = [[x + w / 2, below], [x + cw / 2, below], [x + w - cw / 2, below], [x + cw / 2, above], [x + w / 2, above], [x + w - cw / 2, above], [x + w + GAP + cw / 2, y + h / 2], [x - GAP - cw / 2, y + h / 2]];
      const others = boxes.filter((b) => !same(b, c.box));
      const spot = at.map(([sx, sy]) => ({ text, x: sx, y: sy, w: cw, h: H })).find((s) => free(c.key, s) && !others.some((b) => hits(rect(s, NEAR), b)));
      if (spot) out.set(c.key, spot);
    }
  }
  for (const c of chips) {
    if (!("line" in c)) continue;
    const [x0, y0, x1, y1] = c.line;
    const spot = [...new Set([c.text, c.text.split(" · ").at(-1)!])]
      .flatMap((text) => ALONG.map((t) => ({ text, x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, w: widthOf(text), h: H })))
      .find((s) => free(c.key, s));
    if (spot) out.set(c.key, spot);
  }
  return out;
}
