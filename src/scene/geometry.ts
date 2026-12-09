// Size and anchor points of each entity kind, in cells. Primitives draw to these sizes and the
// camera, links and labels read them, so one table keeps them in step.
import { boundsOf, tile, track, type Box, type P3, type Pt, type Track } from "./iso";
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
  queue: { w: 4, d: 1.2, h: 0.1 },
  llm_call: { w: 2, d: 2, h: 1.45 }, // includes the raised speech notch
  followers: { w: 4.1, d: 3, h: 0.9 },
};

export const SLAB_H = 0.36; // one app-server instance
export const MAX_SLABS = 4;

export function sizeOf(e: Entity): Size {
  if (e.kind === "database" && (e.shards ?? 1) > 1) return { w: 3.6, d: 2, h: 1.0 };
  if (e.kind === "app_server") return { w: 2, d: 2, h: Math.min(MAX_SLABS, Math.max(1, e.instances ?? 1)) * SLAB_H + 0.05 };
  if (e.kind === "author" && e.variant === "celebrity") return { w: 1.2, d: 1.2, h: 1.45 };
  return SIZE[e.kind];
}

export const DEFAULT_TONE: Record<EntityKind, Tone> = {
  client: "neutral", crowd: "neutral", author: "neutral", followers: "memory",
  load_balancer: "compute", app_server: "compute", cache: "memory", database: "storage", queue: "async", llm_call: "model",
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
  if (e.kind === "queue" || e.kind === "crowd") return 0;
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

function paddedFootprint(e: Entity, extra = 0.14, accountHeight = false): Rect2 {
  const s = sizeOf(e);
  const pad = footprintPad(e) + extra;
  // In 2:1 dimetric projection, a block of height h visually covers the floor behind its back edges
  // (x0, y0) by up to h cells. Expanding back edges for destination clipping keeps arrowheads visible
  // at the top-back silhouette of tall stacks (e.g. 4-slab app_server) instead of hiding behind them.
  const backPad = accountHeight ? Math.max(pad, s.h * 0.72) : pad;
  return { x0: e.at[0] - backPad, y0: e.at[1] - backPad, x1: e.at[0] + s.w + pad, y1: e.at[1] + s.d + pad };
}

const inRect = ([x, y]: Pt, r: Rect2) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

// Exact point where segment a -> b crosses the boundary of rectangle r (assuming a is inside and b outside).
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

// Clip a world polyline so it starts at the source footprint edge and ends cleanly at the target
// visible edge (arrowheads never float in empty grid or hide underneath/behind a block).
function clipToFootprints(pts: Pt[], src: Entity, dst: Entity): Pt[] {
  const srcR = paddedFootprint(src, 0.14, false);
  const dstR = paddedFootprint(dst, 0.14, true);
  let out = [...pts];

  // Trim start: advance until outside srcR.
  while (out.length >= 2 && inRect(out[0], srcR) && inRect(out[1], srcR)) out.shift();
  if (out.length >= 2 && inRect(out[0], srcR) && !inRect(out[1], srcR)) {
    out[0] = exitRect(out[0], out[1], srcR);
  }

  // Trim end: walk back from end until outside dstR.
  while (out.length >= 2 && inRect(out[out.length - 1], dstR) && inRect(out[out.length - 2], dstR)) out.pop();
  if (out.length >= 2 && inRect(out[out.length - 1], dstR) && !inRect(out[out.length - 2], dstR)) {
    const n = out.length - 1;
    out[n] = exitRect(out[n], out[n - 1], dstR);
  }

  // Drop degenerate duplicate points created when an elbow sat right on the footprint edge.
  out = out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 0.05);
  return out.length >= 2 ? out : pts;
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

// Orthogonal floor tracks for every link whose endpoints exist. Picks the L-bend that crosses
// fewest intermediate visible blocks when two bends are possible.
export function buildTracks(byId: Map<string, Entity>, links: Link[], visibleIds?: string[]): Map<string, Track> {
  const out = new Map<string, Track>();
  const visible = visibleIds
    ? visibleIds.map((id) => byId.get(id)).filter((e): e is Entity => !!e)
    : [...byId.values()];

  for (const l of links) {
    const a = byId.get(l.from), b = byId.get(l.to);
    if (!a || !b) continue;
    const [ca, cb] = [centre(a), centre(b)];
    const dx = Math.abs(cb[0] - ca[0]);
    const dy = Math.abs(cb[1] - ca[1]);
    const o = l.offset ?? 0;

    // When two entities overlap along the minor axis (e.g. Timeline API and Post store), run a
    // direct straight leg between them instead of an unnecessary dogleg inside the target block.
    const sa = sizeOf(a), sb = sizeOf(b);
    let world: Pt[];
    if (dy >= dx && dx < Math.min(sa.w, sb.w) * 0.55) {
      const mx = (ca[0] + cb[0]) / 2 + o;
      world = [[mx, ca[1]], [mx, cb[1]]];
    } else if (dx > dy && dy < Math.min(sa.d, sb.d) * 0.55) {
      const my = (ca[1] + cb[1]) / 2 + o;
      world = [[ca[0], my], [cb[0], my]];
    } else {
      const blockers = visible
        .filter((e) => e.id !== a.id && e.id !== b.id)
        .map((e) => paddedFootprint(e, 0.1, false));
      const xFirst: Pt[] = [[ca[0], ca[1] + o], [cb[0] + o, ca[1] + o], [cb[0] + o, cb[1]]];
      const yFirst: Pt[] = [[ca[0] + o, ca[1]], [ca[0] + o, cb[1] + o], [cb[0], cb[1] + o]];
      const defaultFirst = dx >= dy ? xFirst : yFirst;
      const altFirst = dx >= dy ? yFirst : xFirst;
      const cDefault = clipToFootprints(defaultFirst, a, b);
      const cAlt = clipToFootprints(altFirst, a, b);
      world = countBlockCrossings(cAlt, blockers) < countBlockCrossings(cDefault, blockers) ? altFirst : defaultFirst;
    }

    out.set(l.id, track(clipToFootprints(world, a, b)));
  }
  return out;
}
