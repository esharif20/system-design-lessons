// The camera is the SVG viewBox. fit() frames a set of entities at the stage's aspect ratio;
// fitFramed() solves for a viewBox that includes both blocks (scene units) and fixed-pixel labels
// with even padding on all sides; toScreen() maps a scene point to CSS pixels.
import type { Box } from "./iso";
import type { View, Entity } from "./types";
import { union } from "./iso";

export const CAMERA_EASE = [0.77, 0, 0.175, 1] as const;
export const CAMERA_S = 0.6;

// Default padding for block-only fit(), in scene units: more on top for labels and pills.
const PAD = { top: 70, side: 36, bottom: 30 };
export const MIN_W = 340; // never zoom closer than this, so a lone node is not a poster

export function fit(boxes: Box[], aspect: number, minW = MIN_W): Box {
  const b = union(boxes);
  let w = Math.max(b.w + PAD.side * 2, minW);
  let h = b.h + PAD.top + PAD.bottom;
  if (w / h < aspect) w = h * aspect;
  else h = w / aspect;
  const cx = b.x + b.w / 2;
  const cy = b.y - PAD.top + (b.h + PAD.top + PAD.bottom) / 2;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

// A fixed-pixel extent attached to a scene-unit point (sx, sy). Blocks contribute corners with zero
// pixel extents; labels contribute their pixel dimensions relative to their block anchor.
export type AnchoredExtent = {
  sx: number;
  sy: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};

export type EdgePad = { top: number; right: number; bottom: number; left: number };

// Solve for the largest scale k (up to width / minW) where every anchored extent fits inside the
// stage with the requested CSS-pixel padding, then centre the resulting content box evenly.
export function fitFramed(
  extents: AnchoredExtent[],
  width: number,
  height: number,
  pad: number | EdgePad = 18,
  minW = MIN_W,
): Box {
  const p: EdgePad = typeof pad === "number" ? { top: pad, right: pad, bottom: pad, left: pad } : pad;
  const availW = Math.max(40, width - p.left - p.right);
  const availH = Math.max(40, height - p.top - p.bottom);
  const kMax = width / Math.max(1, minW);
  const kMin = 0.05;

  const span = (k: number) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const e of extents) {
      minX = Math.min(minX, e.sx * k - e.left);
      maxX = Math.max(maxX, e.sx * k + e.right);
      minY = Math.min(minY, e.sy * k - e.top);
      maxY = Math.max(maxY, e.sy * k + e.bottom);
    }
    return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
  };

  let lo = kMin, hi = kMax;
  // Binary search is monotonic because every span grows linearly with k.
  if (span(hi).w <= availW && span(hi).h <= availH) {
    lo = hi;
  } else {
    for (let iter = 0; iter < 26; iter++) {
      const mid = (lo + hi) / 2;
      const s = span(mid);
      if (s.w <= availW && s.h <= availH) lo = mid;
      else hi = mid;
    }
  }

  const k = lo;
  const s = span(k);
  const midX = (s.minX + s.maxX) / 2;
  const midY = (s.minY + s.maxY) / 2;
  // Centre inside the padded region [p.left, width - p.right] x [p.top, height - p.bottom].
  const targetCx = p.left + availW / 2;
  const targetCy = p.top + availH / 2;
  return {
    x: (midX - targetCx) / k,
    y: (midY - targetCy) / k,
    w: width / k,
    h: height / k,
  };
}

// preserveAspectRatio="xMidYMid meet"
export function toScreen(vb: Box, width: number, height: number, [x, y]: [number, number]): [number, number] {
  const k = Math.min(width / vb.w, height / vb.h);
  const ox = (width - vb.w * k) / 2, oy = (height - vb.h * k) / 2;
  return [ox + (x - vb.x) * k, oy + (y - vb.y) * k];
}

export const lerpBox = (a: Box, b: Box, t: number): Box => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t,
});

export const viewBoxOf = (b: Box) => `${b.x.toFixed(2)} ${b.y.toFixed(2)} ${b.w.toFixed(2)} ${b.h.toFixed(2)}`;

// The phone camera's focus: the step's phoneFocus plus every shown block the step's words name (its
// label, or one of its `aka` names, as a whole word in the title or body). A reader told "Europe"
// must see Europe without asking for the whole system. Without a phoneFocus the full focus is used.
export function namedInStep(step: { title: string; body: string[]; show: string[] }, entities: Entity[]): string[] {
  const text = ` ${[step.title, ...step.body].join(" ")} `.toLowerCase();
  const said = (name: string) => new RegExp(`[^\\p{L}\\p{N}_]${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^\\p{L}\\p{N}_]`, "u").test(text);
  return entities.filter((e) => step.show.includes(e.id) && [e.label, ...(e.aka ?? [])].some(said)).map((e) => e.id);
}

// The view a phone draws (unless "Whole system" is on): instance counts move to the notes
// (View.countsOff), and a step with phoneShow draws only those blocks, its phone focus and the
// links between them.
export function phoneView<V extends View & { title: string; body: string[]; camera: { focus: string[]; phoneFocus?: string[]; phoneShow?: string[] } }>(step: V, entities: Entity[]): V {
  const keep = step.camera.phoneShow;
  if (!keep) return { ...step, countsOff: true, markTags: true };
  const ids = new Set([...keep, ...phoneFocusOf(step, entities)]);
  return { ...step, countsOff: true, markTags: true, show: step.show.filter((id) => ids.has(id)), ghost: step.ghost.filter((id) => ids.has(id)) };
}

export function phoneFocusOf(step: { title: string; body: string[]; show: string[]; camera: { focus: string[]; phoneFocus?: string[] } }, entities: Entity[]): string[] {
  const pf = step.camera.phoneFocus;
  if (!pf) return step.camera.focus;
  const all = [...pf, ...namedInStep(step, entities).filter((id) => !pf.includes(id))];
  return all;
}
