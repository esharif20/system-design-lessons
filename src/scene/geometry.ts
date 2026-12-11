// Size and anchor points of each entity kind, in cells. Primitives draw to these sizes and the
// camera, links and labels read them, so one table keeps them in step.
import { boundsOf, ellipseRadii, project, tile, type Box, type P3, type Pt, type Track } from "./iso";
import type { Entity, EntityKind, Link, Tone } from "./types";

export type Size = { w: number; d: number; h: number };

const SIZE: Record<EntityKind, Size> = {
  client: { w: 1.6, d: 1.2, h: 0.9 },
  crowd: { w: 3, d: 3, h: 1.1 },
  author: { w: 1.2, d: 1.2, h: 1.1 },
  load_balancer: { w: 2.4, d: 2, h: 0.6 },
  app_server: { w: 2, d: 2, h: 1.6 },
  cache: { w: 2, d: 2, h: 1.2 },
  database: { w: 2, d: 2, h: 1.4 },
  queue: { w: 4, d: 1.2, h: 0.2 },
  llm_call: { w: 2, d: 2, h: 1.45 }, // includes the raised speech notch
  followers: { w: 4.1, d: 3, h: 0.9 },
  table: { w: 2.4, d: 2, h: 0.5 },
  document: { w: 2, d: 2.4, h: 0.3 },
  vertex: { w: 1.6, d: 1.6, h: 0.55 },
  code: { w: 3, d: 2, h: 0.22 },
  layer: { w: 2.8, d: 2.8, h: 0.22 },
  cells: { w: 6.4, d: 1.2, h: 0.2 }, // the default strip; sizeOf derives the real one from its cells
};

// A cells block: one cell is CELL_L long along the strip and CELL_D across, inside a CELLS_PAD rim.
export const CELL_L = 1, CELL_D = 1, CELLS_PAD = 0.1;
export function cellsGrid(e: Entity): { across: number; down: number } {
  const n = Math.max(1, e.cells ?? 6);
  if (e.variant === "column") return { across: 1, down: n };
  const down = Math.max(1, e.rows ?? 1);
  return { across: Math.ceil(n / down), down };
}

export const VERTEX_R = 0.72; // a graph vertex is a short puck of this radius
export const SLAB_H = 0.36; // one app-server instance
export const MAX_SLABS = 4;

export function sizeOf(e: Entity): Size {
  const k = e.scale ?? 1;
  let base: Size;
  if (e.kind === "database" && (e.shards ?? 1) > 1) base = { w: 3.6, d: 2, h: 1.0 };
  else if (e.kind === "cache" && e.variant === "timelines") base = { w: 4.1, d: 3.0, h: 0.95 };
  else if (e.kind === "app_server") base = { w: 2, d: 2, h: Math.min(MAX_SLABS, Math.max(1, e.instances ?? 1)) * SLAB_H + 0.05 };
  else if (e.kind === "cells") {
    const g = cellsGrid(e);
    base = { w: g.across * CELL_L + CELLS_PAD * 2, d: g.down * CELL_D + CELLS_PAD * 2, h: SIZE.cells.h };
  } else if (e.kind === "author" && e.variant === "celebrity") base = { w: 1.2, d: 1.2, h: 1.45 };
  else base = SIZE[e.kind];
  return k === 1 ? base : { w: base.w * k, d: base.d * k, h: base.h * k };
}

export const DEFAULT_TONE: Record<EntityKind, Tone> = {
  client: "neutral", crowd: "neutral", author: "neutral", followers: "memory",
  load_balancer: "compute", app_server: "compute", cache: "memory", database: "storage", queue: "async", llm_call: "model",
  table: "storage", document: "memory", vertex: "compute", code: "neutral", layer: "neutral", cells: "storage",
};
export const toneOf = (e: Entity): Tone => e.tone ?? DEFAULT_TONE[e.kind];

export const centre = (e: Entity): Pt => {
  const s = sizeOf(e);
  return [e.at[0] + s.w / 2, e.at[1] + s.d / 2];
};

// Where the label sits: above the top of the entity, at its centre.
export const topAnchor = (e: Entity): P3 => {
  const [cx, cy] = centre(e);
  return [cx, cy, sizeOf(e).h];
};

// Floor pad drawn around an entity's footprint (matches primitives/block.tsx Footprint and people.tsx).
export function footprintPad(e: Entity): number {
  if (e.kind === "crowd" || e.kind === "queue") return 0;
  if (e.kind === "author") return e.variant === "celebrity" ? 0.25 : 0;
  return 0.18;
}

// Projected 4-corner floor footprint polygon, including the ground shadow tile.
export function footprintPoly(e: Entity): Pt[] {
  const s = sizeOf(e);
  return tile(e.at[0], e.at[1], s.w, s.d, footprintPad(e), 0);
}

// Projected 4-corner top face polygon at the entity's full height.
export function topFacePoly(e: Entity): Pt[] {
  const s = sizeOf(e);
  return tile(e.at[0], e.at[1], s.w, s.d, 0, s.h);
}

// Screen box of the whole entity (footprint plus top face), for the camera and label collision.
export function screenBox(e: Entity): Box {
  return boundsOf([...footprintPoly(e), ...topFacePoly(e)]);
}

// How far a link stops short of the entity's centre along each axis: half the footprint plus a gap.
export const trim = (e: Entity, alongX: boolean): number => (alongX ? sizeOf(e).w : sizeOf(e).d) / 2 + 0.35;

type Rect2 = { x0: number; y0: number; x1: number; y1: number };
type HullEdge = { p: Pt; n: Pt };

const SRC_FACE_GAP = 4; // scene units outside source visible silhouette
const DST_GAP = 5; // scene units outside destination visible silhouette (arrowhead tip)

function paddedFootprint(e: Entity, extra = 0.14): Rect2 {
  const s = sizeOf(e);
  const pad = footprintPad(e) + extra;
  return { x0: e.at[0] - pad, y0: e.at[1] - pad, x1: e.at[0] + s.w + pad, y1: e.at[1] + s.d + pad };
}

// 2D Andrew's monotone-chain convex hull.
function convexHull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length <= 2) return pts;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function ellipsePoints(cx: number, cy: number, r: number, z: number, count = 16): Pt[] {
  const [sx, sy] = project(cx, cy, z);
  const [rx, ry] = ellipseRadii(r);
  const out: Pt[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    out.push([sx + Math.cos(a) * rx, sy + Math.sin(a) * ry]);
  }
  return out;
}

// Exact 2D screen-space convex silhouette of the entity's drawn 3D body (matching primitives/entity.tsx
// and primitives/people.tsx), used to clip link endpoints cleanly to every visible face and rim.
export function bodySilhouette(e: Entity, ghost = false): Pt[] {
  const s = sizeOf(e);
  const [x, y] = e.at;
  const cx = x + s.w / 2, cy = y + s.d / 2;

  if (ghost) {
    return convexHull([...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, s.h)]);
  }

  switch (e.kind) {
    case "queue":
      return convexHull([...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, s.h)]);
    case "crowd":
    case "author":
      return convexHull([...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, 0.12)]);
    case "followers":
      return convexHull([...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, 0.22)]);
    case "client":
      return convexHull([
        ...tile(x, y, s.w, s.d, 0, 0),
        ...tile(x, y, s.w, s.d, 0, 0.25),
        ...tile(x + 0.25, y + 0.2, s.w - 0.5, 0.18, 0, s.h),
      ]);
    case "database": {
      const shards = Math.min(8, e.shards ?? 1);
      if (shards <= 1) {
        const r = 0.95 * (e.scale ?? 1);
        return convexHull([...ellipsePoints(cx, cy, r, 0), ...ellipsePoints(cx, cy, r, s.h)]);
      }
      const cols = Math.min(4, shards), rows = Math.ceil(shards / cols);
      const pts: Pt[] = [...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, 0.14)];
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols && j * cols + i < shards; i++) {
          const px = x + 0.45 + i * ((s.w - 0.9) / Math.max(1, cols - 1));
          const py = y + 0.5 + j * ((s.d - 1) / Math.max(1, rows - 1));
          pts.push(...ellipsePoints(px, py, 0.36, s.h, 12));
        }
      }
      return convexHull(pts);
    }
    case "vertex": {
      const r = VERTEX_R * (e.scale ?? 1);
      return convexHull([...ellipsePoints(cx, cy, r, 0), ...ellipsePoints(cx, cy, r, s.h)]);
    }
    case "app_server": {
      const n = Math.min(MAX_SLABS, Math.max(1, e.instances ?? 1));
      return convexHull([...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, n * SLAB_H - 0.04)]);
    }
    default:
      return convexHull([...tile(x, y, s.w, s.d, 0, 0), ...tile(x, y, s.w, s.d, 0, s.h)]);
  }
}

function hullEdges(hull: Pt[]): HullEdge[] {
  const n = hull.length;
  let cx = 0, cy = 0;
  for (const [px, py] of hull) { cx += px; cy += py; }
  cx /= n; cy /= n;
  const edges: HullEdge[] = [];
  for (let i = 0; i < n; i++) {
    const p = hull[i], q = hull[(i + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1];
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    let nx = -dy / len, ny = dx / len;
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
    edges.push({ p, n: [nx, ny] });
  }
  return edges;
}

const inInflatedHull = (pt: Pt, edges: HullEdge[], margin: number): boolean =>
  edges.every((e) => (pt[0] - e.p[0]) * e.n[0] + (pt[1] - e.p[1]) * e.n[1] <= margin);

// Signed distance from point p to a convex hull (> 0 outside, <= 0 inside).
export function distToSilhouette(pt: Pt, hull: Pt[]): number {
  const edges = hullEdges(hull);
  let maxHalfSpace = -Infinity;
  for (const e of edges) {
    const d = (pt[0] - e.p[0]) * e.n[0] + (pt[1] - e.p[1]) * e.n[1];
    if (d > maxHalfSpace) maxHalfSpace = d;
  }
  if (maxHalfSpace <= 0) return maxHalfSpace;
  // Exact Euclidean distance to the closest boundary segment.
  let best = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const vx = b[0] - a[0], vy = b[1] - a[1];
    const len2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * vx + (pt[1] - a[1]) * vy) / len2));
    const d = Math.hypot(pt[0] - (a[0] + vx * t), pt[1] - (a[1] + vy * t));
    if (d < best) best = d;
  }
  return best;
}

// Cyrus-Beck exact exit point of segment a -> b (where a is inside and b is outside the inflated hull).
function exitInflatedHull(a: Pt, b: Pt, edges: HullEdge[], margin: number): Pt {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let tBest = 1;
  for (const e of edges) {
    const den = dx * e.n[0] + dy * e.n[1];
    if (den > 1e-6) {
      const num = margin - ((a[0] - e.p[0]) * e.n[0] + (a[1] - e.p[1]) * e.n[1]);
      tBest = Math.min(tBest, num / den);
    }
  }
  const t = Math.max(0, Math.min(1, tBest));
  return [a[0] + dx * t, a[1] + dy * t];
}

// Clip a projected 2D screen polyline so it leaves the source's exact visible silhouette and arrives
// cleanly at the target's exact visible silhouette (never overlapping top edges or hiding behind blocks).
function clipToSilhouettes(world: Pt[], src: Entity, dst: Entity, ghostSet: Set<string>): Track {
  let pts = world.map(([wx, wy]) => project(wx, wy, 0));
  const srcEdges = hullEdges(bodySilhouette(src, ghostSet.has(src.id)));
  const dstEdges = hullEdges(bodySilhouette(dst, ghostSet.has(dst.id)));
  // A dashed ghost has no faces to stand off from: the tip lands on its outline.
  const DST_FACE_GAP = ghostSet.has(dst.id) ? 0 : DST_GAP;

  while (pts.length >= 2 && inInflatedHull(pts[0], srcEdges, SRC_FACE_GAP) && inInflatedHull(pts[1], srcEdges, SRC_FACE_GAP)) {
    pts.shift();
  }
  if (pts.length >= 2 && inInflatedHull(pts[0], srcEdges, SRC_FACE_GAP) && !inInflatedHull(pts[1], srcEdges, SRC_FACE_GAP)) {
    pts[0] = exitInflatedHull(pts[0], pts[1], srcEdges, SRC_FACE_GAP);
  }

  while (
    pts.length >= 2 &&
    inInflatedHull(pts[pts.length - 1], dstEdges, DST_FACE_GAP) &&
    inInflatedHull(pts[pts.length - 2], dstEdges, DST_FACE_GAP)
  ) {
    pts.pop();
  }
  if (
    pts.length >= 2 &&
    inInflatedHull(pts[pts.length - 1], dstEdges, DST_FACE_GAP) &&
    !inInflatedHull(pts[pts.length - 2], dstEdges, DST_FACE_GAP)
  ) {
    const n = pts.length - 1;
    pts[n] = exitInflatedHull(pts[n], pts[n - 1], dstEdges, DST_FACE_GAP);
  }

  // Drop degenerate duplicate points created when an elbow sat right on a face edge.
  pts = pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1.5);
  if (pts.length < 2) pts = world.map(([wx, wy]) => project(wx, wy, 0));

  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, length: cum[cum.length - 1] };
}

const inRect = ([x, y]: Pt, r: Rect2) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

function exitRect(a: Pt, b: Pt, r: Rect2): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let tBest = 1;
  if (dx > 1e-6) tBest = Math.min(tBest, (r.x1 - a[0]) / dx);
  else if (dx < -1e-6) tBest = Math.min(tBest, (r.x0 - a[0]) / dx);
  if (dy > 1e-6) tBest = Math.min(tBest, (r.y1 - a[1]) / dy);
  else if (dy < -1e-6) tBest = Math.min(tBest, (r.y0 - a[1]) / dy);
  const t = Math.max(0, Math.min(1, tBest));
  return [a[0] + dx * t, a[1] + dy * t];
}

// World-space footprint trim used only to test intermediate block crossings when picking an L-bend.
function clipWorldForCrossings(pts: Pt[], src: Entity, dst: Entity): Pt[] {
  const srcR = paddedFootprint(src, 0.14);
  const dstR = paddedFootprint(dst, 0.14);
  const out = [...pts];
  while (out.length >= 2 && inRect(out[0], srcR) && inRect(out[1], srcR)) out.shift();
  if (out.length >= 2 && inRect(out[0], srcR) && !inRect(out[1], srcR)) out[0] = exitRect(out[0], out[1], srcR);
  while (out.length >= 2 && inRect(out[out.length - 1], dstR) && inRect(out[out.length - 2], dstR)) out.pop();
  if (out.length >= 2 && inRect(out[out.length - 1], dstR) && !inRect(out[out.length - 2], dstR)) {
    const n = out.length - 1;
    out[n] = exitRect(out[n], out[n - 1], dstR);
  }
  return out;
}

// Does an axis-aligned segment a -> b pass through rectangle r?
function segmentHitsRect(a: Pt, b: Pt, r: Rect2): boolean {
  const minX = Math.min(a[0], b[0]), maxX = Math.max(a[0], b[0]);
  const minY = Math.min(a[1], b[1]), maxY = Math.max(a[1], b[1]);
  return maxX > r.x0 && minX < r.x1 && maxY > r.y0 && minY < r.y1;
}

function countBlockCrossings(pts: Pt[], blockers: Rect2[]): number {
  let hits = 0;
  for (const r of blockers) {
    for (let i = 1; i < pts.length; i++) {
      if (segmentHitsRect(pts[i - 1], pts[i], r)) { hits++; break; }
    }
  }
  return hits;
}

// Screen length of a track's last leg; the arrowhead (link.tsx) is about 11 units long.
export const MIN_FINAL_LEG = 24;
export const finalLeg = (t: Track): number => {
  const n = t.pts.length - 1;
  return n < 1 ? 0 : Math.hypot(t.pts[n][0] - t.pts[n - 1][0], t.pts[n][1] - t.pts[n - 1][1]);
};

// Orthogonal floor tracks for every link whose endpoints exist. Picks the L-bend that crosses
// fewest intermediate visible blocks when two bends are possible, and fans distinct links entering
// the same face of a target block so two links never merge or share a final segment.
export function buildTracks(byId: Map<string, Entity>, links: Link[], visibleIds?: string[], ghostIds?: string[]): Map<string, Track> {
  const out = new Map<string, Track>();
  const ghostSet = new Set(ghostIds ?? []);
  const visible = visibleIds
    ? visibleIds.map((id) => byId.get(id)).filter((e): e is Entity => !!e)
    : [...byId.values()];
  const visibleSet = visibleIds ? new Set(visibleIds) : null;

  // Compute automatic per-face entry offsets for links without an explicit offset that arrive at the
  // same target block from the same side, so links fan cleanly along the face instead of merging.
  const activeLinks = links.filter((l) => byId.has(l.from) && byId.has(l.to) && (!visibleSet || (visibleSet.has(l.from) && visibleSet.has(l.to))));
  const autoOffset = new Map<string, number>();
  const faceGroups = new Map<string, { link: Link; sortKey: number }[]>();
  for (const l of activeLinks) {
    if (l.offset !== undefined) continue;
    const a = byId.get(l.from)!, b = byId.get(l.to)!;
    const [ca, cb] = [centre(a), centre(b)];
    const dx = cb[0] - ca[0], dy = cb[1] - ca[1];
    const side = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? "x-" : "x+") : (dy >= 0 ? "y-" : "y+");
    const sortKey = side.startsWith("x") ? ca[1] : ca[0];
    const key = `${l.to}:${side}`;
    const grp = faceGroups.get(key) ?? [];
    grp.push({ link: l, sortKey });
    faceGroups.set(key, grp);
  }
  for (const grp of faceGroups.values()) {
    if (grp.length <= 1) continue;
    grp.sort((a, b) => a.sortKey - b.sortKey);
    const step = Math.min(0.65, 1.3 / (grp.length - 1));
    grp.forEach((item, idx) => {
      autoOffset.set(item.link.id, (idx - (grp.length - 1) / 2) * step);
    });
  }

  for (const l of links) {
    const a = byId.get(l.from), b = byId.get(l.to);
    if (!a || !b) continue;
    const [ca, cb] = [centre(a), centre(b)];
    const dx = Math.abs(cb[0] - ca[0]);
    const dy = Math.abs(cb[1] - ca[1]);
    const o = l.offset ?? autoOffset.get(l.id) ?? 0;

    // When two entities overlap along the minor axis (e.g. Timeline API and Post store), run a
    // direct straight leg between them instead of an unnecessary dogleg inside the target block.
    const sa = sizeOf(a), sb = sizeOf(b);
    let world: Pt[];
    if (l.bend === "direct") {
      // Offset sideways, perpendicular to the line, so two direct links between one pair stay apart.
      const len = Math.hypot(cb[0] - ca[0], cb[1] - ca[1]) || 1;
      const [nx, ny] = [-(cb[1] - ca[1]) / len * o, (cb[0] - ca[0]) / len * o];
      world = [[ca[0] + nx, ca[1] + ny], [cb[0] + nx, cb[1] + ny]];
    } else if (dy >= dx && dx < Math.min(sa.w, sb.w) * 0.55) {
      const mx = (ca[0] + cb[0]) / 2 + o;
      world = [[mx, ca[1]], [mx, cb[1]]];
    } else if (dx > dy && dy < Math.min(sa.d, sb.d) * 0.55) {
      const my = (ca[1] + cb[1]) / 2 + o;
      world = [[ca[0], my], [cb[0], my]];
    } else {
      const blockers = visible
        .filter((e) => e.id !== a.id && e.id !== b.id)
        .map((e) => paddedFootprint(e, 0.1));
      const xFirst: Pt[] = [[ca[0], ca[1] + o], [cb[0] + o, ca[1] + o], [cb[0] + o, cb[1]]];
      const yFirst: Pt[] = [[ca[0] + o, ca[1]], [ca[0] + o, cb[1] + o], [cb[0], cb[1] + o]];
      const defaultFirst = dx >= dy ? xFirst : yFirst;
      const altFirst = dx >= dy ? yFirst : xFirst;
      const cDefault = clipWorldForCrossings(defaultFirst, a, b);
      const cAlt = clipWorldForCrossings(altFirst, a, b);
      if (l.bend) world = l.bend === "x" ? xFirst : yFirst;
      else {
        const [nDefault, nAlt] = [countBlockCrossings(cDefault, blockers), countBlockCrossings(cAlt, blockers)];
        world = nAlt < nDefault ? altFirst : defaultFirst;
        // An elbow next to the target leaves a final leg shorter than the arrowhead, which then sits on
        // the bend; take the other elbow when it crosses no more blocks and arrives on a full leg.
        const other = world === altFirst ? defaultFirst : altFirst;
        const otherCrossings = world === altFirst ? nDefault : nAlt;
        const t = clipToSilhouettes(world, a, b, ghostSet);
        if (finalLeg(t) < MIN_FINAL_LEG && otherCrossings <= Math.min(nDefault, nAlt)) {
          const t2 = clipToSilhouettes(other, a, b, ghostSet);
          if (finalLeg(t2) >= MIN_FINAL_LEG) world = other;
        }
      }
    }

    out.set(l.id, clipToSilhouettes(world, a, b, ghostSet));
  }
  return out;
}
