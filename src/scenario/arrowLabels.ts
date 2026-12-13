// GH-120: what each arrow of a reference carries, and where its short label fits on screen.
import type { DesignGraph, GraphEdge } from "@/src/contracts/graph";
import { along, around, beside, lengthOf, place, zoomLine, zoomPath, type Blocked, type Form, type Line, type Placeable, type Pt, type Rect, type Spot } from "./placement";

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

const LINE = 15;
const DOT = 14;
// Its names, then the first of them with a count, as placement.ts takes them.
function labelForms(f: Flow): Form[] {
  const lines = shortLines(f);
  if (!lines.length) return [];
  const first = f.ops.length > 1 && !f.all ? [[`${opWords(f.ops[0].name)} +${f.ops.length - 1}`], [`${f.ops.length} kinds`]] : [];
  return [lines, ...first].map((l) => ({ text: l.join("\n"), w: Math.ceil(Math.max(...l.map((t) => t.length)) * 6.4 + 6), h: l.length * LINE + 2 }));
}
// The review's tag on each box it checks, against the box's outline.
const TAGS = ["checked by the review", "review"].map((text): Form => ({ text, w: Math.ceil(text.length * 6.4 + 8), h: 20 }));
export const tagItems = (boxes: readonly (Rect & { key: string })[]) =>
  boxes.map((b): Placeable => ({ key: `review:${b.key}`, kind: "chip", owner: b.key, forms: TAGS, spots: (size) => around(b, size, 1, ["above", "below"], "left") }));

export type LabelLine = { key: string; flow: Flow; path: readonly Pt[]; lines: readonly Line[] };
// `dot`: no free spot for words, so a mark on the arrow says the same on hover, focus or tap. `none`: no
// room for that either, and the arrow itself answers.
export type LabelSpot = Rect & { key: string; kind: "label" | "dot" | "none"; text: string };

// `arrows` in scene units; the rest, and what comes back, in screen pixels without the pan. `first`: what
// is placed before the labels (the review's tags), which comes back in `others`. `view` and
// `last` are place()'s: what is on screen, and what was placed before.
export function placeLabels(arrows: readonly LabelLine[], blocked: Blocked, zoom: number, first: readonly Placeable[] = [], view?: Rect, last?: ReadonlyMap<string, Spot>): { labels: LabelSpot[]; others: Map<string, Spot> } {
  const at = arrows.map((a) => ({ key: a.key, flow: a.flow, path: zoomPath(a.path, zoom), lines: a.lines.map((l) => zoomLine(l, zoom)) }));
  // The shortest arrows have the fewest places to go.
  const items = [...at].sort((a, b) => lengthOf(a.path) - lengthOf(b.path)).map((a): Placeable => ({ key: a.key, kind: "arrow", apart: 12, forms: labelForms(a.flow), spots: (size) => beside(a.path, size) }));
  const others = place([...first.map((f) => ({ ...f, priority: 1 })), ...items], { ...blocked, lines: [...(blocked.lines ?? []), ...at.flatMap((a) => a.lines)] }, view, last);
  const taken: Rect[] = [...others.values()];
  const labels = at.map((a): LabelSpot => {
    const spot = others.get(a.key);
    others.delete(a.key);
    if (spot) return { ...spot, key: a.key, kind: "label" };
    const dot: Placeable = { key: a.key, kind: "arrow", forms: [{ text: "", w: DOT, h: DOT }], spots: () => along(a.path).map(({ at: [x, y] }) => [x - DOT / 2, y - DOT / 2]) };
    // On its own arrow, and off every other.
    const free = place([dot], { boxes: blocked.boxes, rects: [...(blocked.rects ?? []), ...taken], lines: [...(blocked.lines ?? []), ...at.filter((o) => o !== a).flatMap((o) => o.lines)] }).get(a.key);
    if (free) taken.push(free);
    const [x, y] = along(a.path)[0]?.at ?? a.path[0];
    return free ? { ...free, key: a.key, kind: "dot" } : { key: a.key, kind: "none", text: "", x: x - DOT / 2, y: y - DOT / 2, w: DOT, h: DOT };
  });
  return { labels, others };
}
