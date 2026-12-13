// GH-123: the one place that decides where words go on the board: busy badges, the labels of "What I
// understood", and what the arrows of a reference carry. Nothing it places overlaps a box, an arrow, an
// arrowhead, a given rectangle or anything else it placed. Each item lists its forms, longest first, and
// the spots each could take, best first. Where no form has a free spot, the item is left out.
// All in screen pixels without the pan, so what is placed holds still while the board is dragged.
import type { Box } from "./board";

export type Rect = Box;
export type Size = { w: number; h: number };
export type Pt = readonly [number, number];
export type Line = readonly [number, number, number, number];
export type Form = Size & { text: string };
export type Placeable = {
  key: string;
  kind: "badge" | "chip" | "arrow" | "card";
  forms: readonly Form[];
  spots: (size: Size) => readonly Pt[]; // top left corners
  owner?: string; // the key of the box it belongs to, which it may sit right against
  near?: number; // the least distance to any other box: closer, it reads as that box's
  apart?: number; // the least distance to anything else placed
  priority?: number; // higher goes first; else in the order given
};
export type Blocked = { boxes?: readonly (Rect & { key: string })[]; lines?: readonly Line[]; rects?: readonly Rect[] };
export type Spot = Rect & { form: number; text: string };

const NEAR = 2;
const APART = 3;
export const LINE_PAD = 4; // a hand-drawn line's own width, and how far it strays

export const hits = (a: Rect, b: Rect, by = 0) => a.x < b.x + b.w + by && b.x < a.x + a.w + by && a.y < b.y + b.h + by && b.y < a.y + a.h + by;
// Whether the line comes within `by` of the box.
export function crosses([x0, y0, x1, y1]: Line, b: Rect, by = 0): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [[x0, x1 - x0, b.x - by, b.x + b.w + by], [y0, y1 - y0, b.y - by, b.y + b.h + by]]) {
    if (d === 0) { if (p <= lo || p >= hi) return false; continue; }
    const [s, e] = [(lo - p) / d, (hi - p) / d].sort((m, n) => m - n);
    [t0, t1] = [Math.max(t0, s), Math.min(t1, e)];
  }
  return t0 < t1;
}

// `view`: where every spot must lie, for things that may not leave the screen. `last`: what was placed
// before. Whatever still fits where it was stays there, so a small change moves few of them.
export function place(items: readonly Placeable[], blocked: Blocked, view?: Rect, last?: ReadonlyMap<string, Spot>): Map<string, Spot> {
  const out = new Map<string, Spot>();
  const { boxes = [], lines = [], rects = [] } = blocked;
  const order = [...items].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  const apart = new Map(items.map((i) => [i.key, i.apart ?? APART]));
  const free = (i: Placeable, r: Rect) =>
    (!view || (r.x >= view.x && r.y >= view.y && r.x + r.w <= view.x + view.w && r.y + r.h <= view.y + view.h)) &&
    !boxes.some((b) => hits(r, b, b.key === i.owner ? 0 : (i.near ?? NEAR))) &&
    !rects.some((b) => hits(r, b, NEAR)) &&
    !lines.some((l) => crosses(l, r, LINE_PAD)) &&
    ![...out].some(([k, o]) => k !== i.key && hits(r, o, Math.max(apart.get(k)!, apart.get(i.key)!)));
  const find = (i: Placeable, form: number): Spot | undefined => {
    const { w, h, text } = i.forms[form];
    const at = i.spots({ w, h }).find(([x, y]) => free(i, { x, y, w, h }));
    return at && { x: at[0], y: at[1], w, h, text, form };
  };
  for (const i of last ? order : []) {
    const was = last!.get(i.key);
    const form = was ? i.forms.findIndex((f) => f.text === was.text && f.w === was.w && f.h === was.h) : -1;
    if (was && form >= 0 && free(i, was) && i.spots(was).some(([x, y]) => Math.abs(x - was.x) < 0.5 && Math.abs(y - was.y) < 0.5)) out.set(i.key, { ...was, form });
  }
  // Every item gets its shortest form before any gets a longer one, so a long one never takes the only
  // room a neighbour has.
  for (const i of order) {
    const s = i.forms.length && !out.has(i.key) ? find(i, i.forms.length - 1) : undefined;
    if (s) out.set(i.key, s);
  }
  for (const i of order) {
    for (let f = 0; f < (out.get(i.key)?.form ?? 0); f++) {
      const s = find(i, f);
      if (s) { out.set(i.key, s); break; }
    }
  }
  return out;
}

type ArrowEl = { x?: number; y?: number; width?: number; height?: number; points?: readonly (readonly number[])[]; roundness?: unknown; elbowed?: boolean; startArrowhead?: string | null; endArrowhead?: string | null };
const HEAD = 25; // Excalidraw's arrowhead, in scene units: never over half the last stretch, 20 degrees each side
const ANGLE = (20 * Math.PI) / 180;

// An arrow as it is drawn, in scene units: the line, and every stroke of it with its heads.
export function arrowShape(a: ArrowEl): { path: Pt[]; lines: Line[] } {
  const [x, y] = [a.x ?? 0, a.y ?? 0];
  const pts = (a.points?.length ? a.points : [[0, 0], [a.width ?? 0, a.height ?? 0]]).map((p): Pt => [x + p[0], y + p[1]]);
  const path = a.roundness && !a.elbowed && pts.length > 2 ? curve(pts) : pts;
  const lines: Line[] = path.slice(1).map((p, i) => [...path[i], ...p] as const);
  const head = (tip: Pt, from: Pt, before: Pt) => {
    const size = Math.min(HEAD, Math.hypot(tip[0] - before[0], tip[1] - before[1]) / 2);
    const back = Math.atan2(from[1] - tip[1], from[0] - tip[0]);
    for (const turn of [ANGLE, -ANGLE]) lines.push([...tip, tip[0] + size * Math.cos(back + turn), tip[1] + size * Math.sin(back + turn)]);
  };
  if (pts.length > 1) {
    if (a.endArrowhead !== null) head(path.at(-1)!, path.at(-2)!, pts.at(-2)!);
    if (a.startArrowhead) head(path[0], path[1], pts[1]);
  }
  return { path, lines };
}
// The smooth line Excalidraw draws through three points or more (Catmull-Rom), as short straight ones.
function curve(p: readonly Pt[]): Pt[] {
  const out: Pt[] = [p[0]];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, d] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const on = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      out.push([on(0), on(1)]);
    }
  }
  return out;
}

export const zoomBox = (b: Rect, z: number): Rect => ({ x: b.x * z, y: b.y * z, w: b.w * z, h: b.h * z });
export const zoomLine = ([a, b, c, d]: Line, z: number): Line => [a * z, b * z, c * z, d * z];
export const zoomPath = (path: readonly Pt[], z: number): Pt[] => path.map(([x, y]) => [x * z, y * z]);
export const lengthOf = (path: readonly Pt[]) => path.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);

const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];
// Points along a line, from its middle outwards, each with the direction the line runs there.
export function along(path: readonly Pt[]): { at: Pt; dir: Pt }[] {
  const total = lengthOf(path);
  if (!total) return [];
  return ALONG.map((t) => {
    let left = t * total;
    for (let i = 1; ; i++) {
      const [a, b] = [path[i - 1], path[i]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (left > long && i < path.length - 1) { left -= long; continue; }
      const dir: Pt = long ? [(b[0] - a[0]) / long, (b[1] - a[1]) / long] : [1, 0];
      return { at: [a[0] + dir[0] * left, a[1] + dir[1] * left], dir };
    }
  });
}
// The spots beside a line: above it first, from its middle outwards, just clear of it or of its head.
export function beside(path: readonly Pt[], { w, h }: Size): Pt[] {
  return along(path).flatMap(({ at, dir }) => {
    const n: Pt = dir[0] < 0 ? [-dir[1], dir[0]] : [dir[1], -dir[0]]; // up, or to the right of a line straight down
    return [1, -1].flatMap((side) => [LINE_PAD + 1, LINE_PAD + 10].map((off): Pt => {
      const d = side * ((w / 2) * Math.abs(n[0]) + (h / 2) * Math.abs(n[1]) + off);
      return [at[0] + n[0] * d - w / 2, at[1] + n[1] * d - h / 2];
    }));
  });
}
// The spots around a box, in the order asked for.
export function around(b: Rect, { w, h }: Size, gap: number, order: readonly ("above" | "below")[], from: "left" | "mid" | "right"): Pt[] {
  const x = { left: b.x, mid: b.x + (b.w - w) / 2, right: b.x + b.w - w };
  const across = [from, ...(["right", "left", "mid"] as const).filter((k) => k !== from)];
  return [
    ...order.flatMap((o) => across.map((k): Pt => [x[k], o === "above" ? b.y - h - gap : b.y + b.h + gap])),
    [b.x + b.w + gap, b.y + (b.h - h) / 2],
    [b.x - w - gap, b.y + (b.h - h) / 2],
  ];
}
