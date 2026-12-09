// The camera is the SVG viewBox. fit() frames a set of entities at the stage's aspect ratio;
// toScreen() maps a scene point to CSS pixels so the HTML overlay sits exactly on the drawing.
import type { Box } from "./iso";
import { union } from "./iso";

export const CAMERA_EASE = [0.77, 0, 0.175, 1] as const;
export const CAMERA_S = 0.6;

// Padding around the framed entities, in scene units: more on top for labels and pills.
const PAD = { top: 70, side: 36, bottom: 30 };
const MIN_W = 340; // never zoom closer than this, so a lone node is not a poster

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
