// Each kit component has one thing an arrow should land on: an invisible rectangle over its whole
// box (GH-71). Without it Excalidraw binds to the visible body, which an icon overlaps (the CDN's
// globe, the worker's gear), so arrow heads ended inside the drawing. Pure: no Excalidraw import.
//
// Why a rectangle and a z-order switch: Excalidraw 0.18 binds to the topmost bindable element under
// the pointer, so the outline must be on top while an arrow is drawn. It is also a text container,
// so left on top a double-click would write into it and the label could not be renamed. `locked`
// would stop both, but a locked piece is left behind when its group is moved. So the outline rests
// at the bottom of its group and is raised while the arrow tool or an arrow is in use.
export type El = {
  id: string;
  type: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  points?: readonly (readonly [number, number])[];
  isDeleted?: boolean;
  groupIds?: readonly string[];
  elbowed?: boolean;
  version?: number;
  versionNonce?: number;
  customData?: Record<string, unknown>;
  boundElements?: readonly { id: string; type: string }[] | null;
  startBinding?: { elementId: string; focus?: number; gap?: number; fixedPoint?: readonly number[] } | null;
  endBinding?: { elementId: string; focus?: number; gap?: number; fixedPoint?: readonly number[] } | null;
};
export type Box = { x: number; y: number; w: number; h: number };

export const GAP = 6; // between an arrow head and the outline
export const outlineId = (id: string) => `ring_${id}`;
export const isOutline = (e: El) => (e.customData?.sdmPart as { outline?: boolean } | undefined)?.outline === true;
const isMain = (e: El) => Boolean((e.customData?.sdm as { type?: unknown } | undefined)?.type) && e.type !== "arrow";
// The innermost group is the component's own; a person may group components together on top of it.
const groupOf = (e: El) => e.groupIds?.[0];

// The box around shapes. A line's x and y are where its points start, not its top-left corner, so its
// points are measured too. Rotation is ignored, as the kit never rotates.
export function boxOf(parts: readonly El[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of parts) {
    const pts = e.points ?? [[0, 0]];
    const ex = (e.x ?? 0) + Math.min(...pts.map((p) => p[0]));
    const ey = (e.y ?? 0) + Math.min(...pts.map((p) => p[1]));
    x0 = Math.min(x0, ex); y0 = Math.min(y0, ey);
    x1 = Math.max(x1, ex + (e.width ?? 0)); y1 = Math.max(y1, ey + (e.height ?? 0));
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const outlineShape = (id: string, box: Box, groupIds: readonly string[]) => ({
  id: outlineId(id),
  type: "rectangle" as const,
  x: box.x,
  y: box.y,
  width: box.w,
  height: box.h,
  // One part in 255 of white: invisible, but Excalidraw only binds inside a shape that counts as filled.
  backgroundColor: "#ffffff01",
  strokeColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 1,
  roughness: 0,
  roundness: null,
  groupIds: [...groupIds],
  customData: { sdmPart: { of: id, outline: true } },
});

const bump = <T extends El>(e: T, patch: Partial<El>): T => ({ ...e, ...patch, version: (e.version ?? 0) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31) });

type Pt = [number, number];
// Where the line from `from` towards `to` first enters the box, or null if it never does.
function enter(from: Pt, to: Pt, b: Box): Pt | null {
  const d: Pt = [to[0] - from[0], to[1] - from[1]];
  const lo: Pt = [b.x, b.y];
  const hi: Pt = [b.x + b.w, b.y + b.h];
  let t0 = 0, t1 = Infinity;
  for (const i of [0, 1]) {
    if (d[i] === 0) {
      if (from[i] < lo[i] || from[i] > hi[i]) return null;
      continue;
    }
    const [a, z] = [(lo[i] - from[i]) / d[i], (hi[i] - from[i]) / d[i]].sort((p, q) => p - q);
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, z);
  }
  return t0 > 0 && t0 <= t1 ? [from[0] + d[0] * t0, from[1] + d[1] * t0] : null;
}

// The arrow with one end moved onto the outline: along its own last segment, else towards the centre.
function land<T extends El>(arrow: T, end: "startBinding" | "endBinding", ring: El): T {
  const pts = (arrow.points ?? []).map(([x, y]) => [(arrow.x ?? 0) + x, (arrow.y ?? 0) + y] as Pt);
  const box = boxOf([ring]);
  const grown = { x: box.x - GAP, y: box.y - GAP, w: box.w + 2 * GAP, h: box.h + 2 * GAP };
  if (pts.length > 1) {
    const i = end === "startBinding" ? 0 : pts.length - 1;
    const from = pts[end === "startBinding" ? 1 : pts.length - 2];
    const hit = enter(from, pts[i], grown) ?? enter(from, [box.x + box.w / 2, box.y + box.h / 2], grown);
    if (hit) pts[i] = hit;
  }
  const [x, y] = pts[0] ?? [arrow.x ?? 0, arrow.y ?? 0];
  const points = pts.map((p) => [p[0] - x, p[1] - y] as Pt);
  const tip = pts[end === "startBinding" ? 0 : pts.length - 1] ?? [x, y];
  const binding = { ...arrow[end]!, elementId: ring.id, focus: 0, gap: GAP, ...(arrow.elbowed ? { fixedPoint: [(tip[0] - box.x) / box.w, (tip[1] - box.y) / box.h] } : {}) };
  const span = (i: 0 | 1) => Math.max(0, ...points.map((p) => p[i])) - Math.min(0, ...points.map((p) => p[i]));
  return bump(arrow, { x, y, points, width: span(0), height: span(1), [end]: binding });
}

// Excalidraw binds an arrow released over a shape but leaves its head where the mouse was.
function inside(arrow: El, end: "startBinding" | "endBinding", ring: El): boolean {
  const p = arrow.points?.[end === "startBinding" ? 0 : arrow.points.length - 1];
  if (!p) return false;
  const [x, y] = [(arrow.x ?? 0) + p[0], (arrow.y ?? 0) + p[1]];
  const b = boxOf([ring]);
  const g = GAP - 0.5; // an end already one gap out is left alone
  return x > b.x - g && x < b.x + b.w + g && y > b.y - g && y < b.y + b.h + g;
}

const SHORT = 24; // the least an arrow can be and still show its head
// Two components drawn so close that a gap at each end leaves no arrow: the head ends on the target's
// edge, and the tail starts inside the source to make up the length. Worked out from the boxes alone,
// so it gives the same arrow every time, and the usual one again once they are moved apart.
function squeeze<T extends El>(arrow: T, source: El, target: El): T | null {
  if (arrow.points?.length !== 2 || arrow.elbowed) return null;
  const [a, b] = [boxOf([source]), boxOf([target])];
  const [from, to]: Pt[] = [[a.x + a.w / 2, a.y + a.h / 2], [b.x + b.w / 2, b.y + b.h / 2]];
  const [tail, head] = [enter(to, from, a), enter(from, to, b)];
  if (!tail || !head) return null; // one's middle is inside the other
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const u: Pt = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
  if ((head[0] - tail[0]) * u[0] + (head[1] - tail[1]) * u[1] >= SHORT + 2 * GAP) return null;
  const [x, y]: Pt = [head[0] - u[0] * SHORT, head[1] - u[1] * SHORT];
  const d: Pt = [head[0] - x, head[1] - y];
  const bind = (end: "startBinding" | "endBinding", ring: El) => ({ ...arrow[end]!, elementId: ring.id, focus: 0, gap: 1 });
  return bump(arrow, { x, y, points: [[0, 0], d], width: Math.abs(d[0]), height: Math.abs(d[1]), startBinding: bind("startBinding", source), endBinding: bind("endBinding", target) });
}
const sameLine = (a: El, b: El) => {
  const flat = (e: El) => [e.x ?? 0, e.y ?? 0, ...(e.points ?? []).flat()];
  const [p, q] = [flat(a), flat(b)];
  return p.length === q.length && p.every((n, i) => Math.abs(n - q[i]) < 0.01);
};

// Moves any arrow end that is bound to a component's body, or that stops inside its outline, onto the
// outline. Returns the same array when there is nothing to move, so it is safe to call on every change.
export function snapArrows<T extends El>(elements: readonly T[]): readonly T[] {
  const rings = new Map(elements.filter((e) => !e.isDeleted && isOutline(e)).map((e) => [groupOf(e), e]));
  const target = new Map<string, T>();
  const byId = new Map([...rings.values()].map((r) => [r.id, r]));
  for (const e of elements) {
    const ring = !e.isDeleted && isMain(e) ? rings.get(groupOf(e)) : undefined;
    if (ring) target.set(e.id, ring);
  }
  const moved = new Map<string, T>();
  const gained = new Map<string, Set<string>>(); // outline id -> arrow ids now bound to it
  for (const a of elements) {
    if (a.isDeleted || a.type !== "arrow") continue;
    let next = a;
    const ringOf = (end: "startBinding" | "endBinding") => target.get(a[end]?.elementId ?? "") ?? byId.get(a[end]?.elementId ?? "");
    const [source, dest] = [ringOf("startBinding"), ringOf("endBinding")];
    const tight = source && dest && source !== dest ? squeeze(a, source, dest) : null;
    if (tight) {
      if (a.startBinding?.elementId === source!.id && a.endBinding?.elementId === dest!.id && sameLine(a, tight)) continue;
      moved.set(a.id, tight);
      for (const r of [source!, dest!]) gained.set(r.id, (gained.get(r.id) ?? new Set()).add(a.id));
      continue;
    }
    for (const end of ["startBinding", "endBinding"] as const) {
      const bound = next[end]?.elementId ?? "";
      const own = byId.get(bound);
      const ring = target.get(bound) ?? (own && inside(next, end, own) ? own : undefined);
      if (!ring) continue;
      const landed = land(next, end, ring);
      // Overlapping components leave no way out of the box: nothing to rewrite, or it would loop.
      if (bound === ring.id && JSON.stringify([landed.x, landed.y, landed.points]) === JSON.stringify([next.x, next.y, next.points])) continue;
      next = landed;
      gained.set(ring.id, (gained.get(ring.id) ?? new Set()).add(a.id));
    }
    if (next !== a) moved.set(a.id, next);
  }
  if (!moved.size) return elements;
  return elements.map((e) => {
    if (moved.has(e.id)) return moved.get(e.id)!;
    if (target.has(e.id) && e.boundElements?.some((b) => moved.has(b.id))) return bump(e, { boundElements: e.boundElements.filter((b) => !moved.has(b.id)) });
    const arrows = gained.get(e.id);
    if (!arrows) return e;
    const kept = (e.boundElements ?? []).filter((b) => !arrows.has(b.id));
    return bump(e, { boundElements: [...kept, ...[...arrows].map((id) => ({ id, type: "arrow" }))] });
  });
}

// Raised: every outline above all shapes, so the pointer finds it first. Resting: each just below its
// own component. Returns the same array when the order already holds.
export function orderOutlines<T extends El>(elements: readonly T[], raised: boolean): readonly T[] {
  const first = new Map<string | undefined, number>();
  let lastShape = -1;
  elements.forEach((e, i) => {
    if (e.isDeleted || isOutline(e) || e.type === "arrow") return;
    lastShape = i;
    if (!first.has(groupOf(e))) first.set(groupOf(e), i);
  });
  const rings = elements.filter((e) => isOutline(e));
  const holds = elements.every((e, i) => e.isDeleted || !isOutline(e) || (raised ? i > lastShape : i < (first.get(groupOf(e)) ?? Infinity)));
  if (holds) return elements;
  const rest = elements.filter((e) => !isOutline(e));
  if (raised) return [...rest, ...rings];
  const by = new Map(rings.map((r) => [groupOf(r), r]));
  const out: T[] = [];
  for (const e of rest) {
    const ring = by.get(groupOf(e));
    if (ring) {
      out.push(ring);
      by.delete(groupOf(e));
    }
    out.push(e);
  }
  return [...out, ...by.values()];
}

// A board saved before GH-71 has no outlines: add them and move its arrows onto them.
export function upgradeBoard<T extends El>(elements: readonly T[]): readonly T[] {
  const have = new Set(elements.filter((e) => !e.isDeleted && isOutline(e)).map(groupOf));
  const added = elements
    .filter((e) => !e.isDeleted && isMain(e) && groupOf(e) && !have.has(groupOf(e)))
    .map((main) => {
      const parts = elements.filter((e) => !e.isDeleted && e.type !== "arrow" && groupOf(e) === groupOf(main));
      // The main id keeps two copies of one component apart.
      return { ...outlineShape(main.id, boxOf(parts), main.groupIds!), customData: { sdmPart: { of: (main.customData!.sdm as { id?: string }).id, outline: true } } } as unknown as T;
    });
  return snapArrows(added.length ? orderOutlines([...elements, ...added], false) : elements);
}
