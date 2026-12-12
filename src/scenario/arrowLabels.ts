// GH-120: what each arrow of a reference carries, and where its short label fits on screen.
import type { DesignGraph, GraphEdge } from "@/src/contracts/graph";
import type { Box } from "./board";

type Pt = [number, number];
// One per drawn line: edges between the same two boxes lie on top of each other.
export type Flow = { key: string; from: string; to: string; edgeIds: string[]; ops: { name: string; onMiss: boolean }[]; all: boolean };

// An edge with no `ops` takes every operation that reaches it, so operations are followed from the
// boxes nothing points at. `names`: the operations of the run, for a design that names none itself.
export function flows(graph: DesignGraph, names: readonly string[] = []): Flow[] {
  const all = [...new Set([...names, ...graph.edges.flatMap((e) => e.ops ?? [])])];
  const into = new Set(graph.edges.map((e) => e.to));
  const reach = new Map(graph.nodes.map((n) => [n.id, new Set(into.has(n.id) ? [] : all)]));
  const carried = (e: GraphEdge) => (e.ops ?? all).filter((o) => reach.get(e.from)?.has(o));
  for (let grew = true; grew; ) {
    grew = false;
    for (const e of graph.edges) for (const o of carried(e)) if (reach.has(e.to) && !reach.get(e.to)!.has(o)) { reach.get(e.to)!.add(o); grew = true; }
  }
  const out = new Map<string, Flow>();
  for (const e of graph.edges) {
    const key = `${e.from}>${e.to}`;
    const f = out.get(key) ?? { key, from: e.from, to: e.to, edgeIds: [], ops: [], all: false };
    f.edgeIds.push(e.id);
    for (const name of carried(e)) {
      const had = f.ops.find((o) => o.name === name);
      if (had) had.onMiss &&= !!e.missOf;
      else f.ops.push({ name, onMiss: !!e.missOf });
    }
    f.all = all.length > 1 && f.ops.length === all.length && f.ops.every((o) => !o.onMiss);
    out.set(key, f);
  }
  return [...out.values()];
}

export const opWords = (op: string) => op.replaceAll("_", " ");
const LONG = 20; // characters on one line of a label
// Two lines at most. What does not fit is counted: hover, focus or tap names every operation.
export function shortLines(f: Flow): string[] {
  if (f.all) return ["all"];
  const names = f.ops.map((o) => opWords(o.name));
  if (names.length < 2) return names.flatMap((n) => (n.length > LONG ? halves(n.split(" "), " ") : [n]));
  if (names.length === 2) return names;
  for (let k = names.length; k > 1; k--) {
    const rest = names.length - k;
    const two = halves([...names.slice(0, k), ...(rest ? [`+${rest} more`] : [])], ", ");
    if (Math.max(...two.map((l) => l.length)) <= LONG) return two;
  }
  return [names[0], `+${names.length - 1} more`];
}
// The words split over two lines as evenly as they go.
function halves(words: string[], joint: string): string[] {
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(joint) + joint.trim(), words.slice(i + 1).join(joint)]);
  const longest = (s: string[]) => Math.max(...s.map((l) => l.length));
  return splits.length ? splits.reduce((a, s) => (longest(s) < longest(a) ? s : a)) : words;
}

const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const LINE = 15;
const DOT = 14;
const APART = 12; // between two labels, so each reads as its own arrow's
const OFF = 4; // between a label and its arrow
const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];
// Whether the line from a to b passes through the box.
function crosses(a: Pt, b: Pt, box: Box): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [[a[0], b[0] - a[0], box.x, box.x + box.w], [a[1], b[1] - a[1], box.y, box.y + box.h]]) {
    if (d === 0) { if (p <= lo || p >= hi) return false; continue; }
    const [s, e] = [(lo - p) / d, (hi - p) / d].sort((m, n) => m - n);
    [t0, t1] = [Math.max(t0, s), Math.min(t1, e)];
  }
  return t0 < t1;
}
export type LabelSpot = Box & { key: string; kind: "label" | "dot" };

// Screen pixels without the pan. A label sits beside its own arrow, above it where it can, clear of
// every box and other label, and of the other arrows if there is room;
// one with no such place becomes a dot on the arrow, which says the same on hover, focus or tap.
export function placeLabels(lines: readonly { key: string; from: Pt; to: Pt; text: readonly string[] }[], boxes: readonly Box[], zoom: number): LabelSpot[] {
  const taken: Box[] = boxes.map((b) => ({ x: b.x * zoom, y: b.y * zoom, w: b.w * zoom, h: b.h * zoom }));
  const scaled = lines.map((l) => ({ ...l, from: [l.from[0] * zoom, l.from[1] * zoom] as Pt, to: [l.to[0] * zoom, l.to[1] * zoom] as Pt }));
  const length = (l: { from: Pt; to: Pt }) => Math.hypot(l.to[0] - l.from[0], l.to[1] - l.from[1]);
  // The shortest lines have the fewest places to go.
  return [...scaled].sort((a, b) => length(a) - length(b)).map((l) => {
    const long = length(l) || 1;
    const [nx, ny] = [(l.to[1] - l.from[1]) / long, -(l.to[0] - l.from[0]) / long];
    const up = ny > 0 ? -1 : 1;
    const at = (w: number, h: number, sides: number[], off: number) => {
      const d = (w / 2) * Math.abs(nx) + (h / 2) * Math.abs(ny) + off;
      return ALONG.flatMap((t) => sides.map((s): Box => ({ x: l.from[0] + (l.to[0] - l.from[0]) * t + nx * s * d - w / 2, y: l.from[1] + (l.to[1] - l.from[1]) * t + ny * s * d - h / 2, w, h })));
    };
    const open = (b: Box) => !taken.some((t) => hits(b, t));
    const w = Math.max(0, ...l.text.map((t) => t.length)) * 6 + 5;
    const spots = l.text.length ? at(w, l.text.length * LINE + 2, [up, -up], OFF).filter(open) : [];
    const free = spots.find((b) => !scaled.some((o) => o !== l && crosses(o.from, o.to, b))) ?? spots[0];
    const dots = ALONG.map((t): Box => ({ x: l.from[0] + (l.to[0] - l.from[0]) * t - DOT / 2, y: l.from[1] + (l.to[1] - l.from[1]) * t - DOT / 2, w: DOT, h: DOT }));
    const spot: LabelSpot = free ? { ...free, key: l.key, kind: "label" } : { ...(dots.find(open) ?? dots[0]), key: l.key, kind: "dot" };
    taken.push({ x: spot.x - APART, y: spot.y - APART, w: spot.w + 2 * APART, h: spot.h + 2 * APART });
    return spot;
  });
}
