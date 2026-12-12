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
export const shortLines = (f: Flow) => (f.all ? ["all"] : f.ops.map((o) => opWords(o.name)));

const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const LINE = 15;
const DOT = 14;
const APART = 12; // between two labels, so each reads as its own arrow's
export type LabelSpot = Box & { key: string; kind: "label" | "dot" };

// Screen pixels without the pan. A label sits on its own line, or just above a level one so the arrow
// still shows, clear of every box and other label;
// one with no such place becomes a dot, which says the same on hover, focus or tap.
export function placeLabels(lines: readonly { key: string; from: Pt; to: Pt; text: readonly string[] }[], boxes: readonly Box[], zoom: number): LabelSpot[] {
  const taken: Box[] = boxes.map((b) => ({ x: b.x * zoom, y: b.y * zoom, w: b.w * zoom, h: b.h * zoom }));
  // The shortest lines have the fewest places to go.
  const order = [...lines].sort((a, b) => Math.hypot(a.to[0] - a.from[0], a.to[1] - a.from[1]) - Math.hypot(b.to[0] - b.from[0], b.to[1] - b.from[1]));
  return order.map((l) => {
    const [dx, dy] = [Math.abs(l.to[0] - l.from[0]), Math.abs(l.to[1] - l.from[1])];
    const at = (w: number, h: number, lift = 0) =>
      [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82]
        .map((t): Box => ({ x: (l.from[0] + (l.to[0] - l.from[0]) * t) * zoom - w / 2, y: (l.from[1] + (l.to[1] - l.from[1]) * t) * zoom - h / 2 - lift, w, h }));
    const w = Math.max(0, ...l.text.map((t) => t.length)) * 6 + 5;
    const h = l.text.length * LINE + 2;
    const free = l.text.length ? at(w, h, dy < dx * 0.25 ? h / 2 + 3 : 0).find((b) => !taken.some((t) => hits(b, t))) : undefined;
    const spot: LabelSpot = free ? { ...free, key: l.key, kind: "label" } : { ...(at(DOT, DOT).find((b) => !taken.some((t) => hits(b, t))) ?? at(DOT, DOT)[0]), key: l.key, kind: "dot" };
    taken.push({ x: spot.x - APART, y: spot.y - APART, w: spot.w + 2 * APART, h: spot.h + 2 * APART });
    return spot;
  });
}
