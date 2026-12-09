// 2:1 dimetric projection on a cell grid. World x runs down-right on screen, y down-left, z up.
// Everything the stage draws goes through project(), so the camera, the overlay and the packets agree.
export const CELL_W = 28; // half the screen width of one cell
export const CELL_H = 14; // half its screen height
export const CELL_Z = 28; // screen height of one unit of z

export type Pt = [number, number];
export type P3 = [number, number, number];
export type Box = { x: number; y: number; w: number; h: number };

export const project = (x: number, y: number, z = 0): Pt => [(x - y) * CELL_W, (x + y) * CELL_H - z * CELL_Z];

export const pathOf = (pts: Pt[], close = true): string =>
  pts.map(([x, y], i) => `${i ? "L" : "M"}${round(x)} ${round(y)}`).join("") + (close ? "Z" : "");

const round = (n: number) => Math.round(n * 100) / 100;

export function boundsOf(pts: Pt[]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const union = (boxes: Box[]): Box =>
  boundsOf(boxes.flatMap((b) => [[b.x, b.y], [b.x + b.w, b.y + b.h]] as Pt[]));

// The three visible faces of a box whose back corner is (x, y, z0), w cells along x, d along y and
// h high, with the top edges chamfered by c: the top face is inset and two bevels join it to the sides.
export function prism(x: number, y: number, w: number, d: number, h: number, c = 0, z0 = 0) {
  const zb = z0 + h - c; // where the sides end and the bevels begin
  const P = (px: number, py: number, pz: number) => project(px, py, pz);
  const top = [P(x + c, y + c, z0 + h), P(x + w - c, y + c, z0 + h), P(x + w - c, y + d - c, z0 + h), P(x + c, y + d - c, z0 + h)];
  const left = [P(x, y + d, z0), P(x + w, y + d, z0), P(x + w, y + d, zb), P(x, y + d, zb)]; // faces +y
  const right = [P(x + w, y, z0), P(x + w, y + d, z0), P(x + w, y + d, zb), P(x + w, y, zb)]; // faces +x
  const bevelLeft = [P(x, y + d, zb), P(x + w, y + d, zb), P(x + w - c, y + d - c, z0 + h), P(x + c, y + d - c, z0 + h)];
  const bevelRight = [P(x + w, y, zb), P(x + w, y + d, zb), P(x + w - c, y + d - c, z0 + h), P(x + w - c, y + c, z0 + h)];
  // The silhouette, for hit testing and the camera.
  const outline = [P(x, y, zb), P(x + c, y + c, z0 + h), P(x + w - c, y + c, z0 + h), P(x + w, y, zb), P(x + w, y, z0), P(x + w, y + d, z0), P(x, y + d, z0), P(x, y + d, zb)];
  return { top, left, right, bevelLeft, bevelRight, outline };
}

// A floor rectangle, optionally grown by `pad` cells on every side.
export const tile = (x: number, y: number, w: number, d: number, pad = 0, z = 0): Pt[] =>
  [project(x - pad, y - pad, z), project(x + w + pad, y - pad, z), project(x + w + pad, y + d + pad, z), project(x - pad, y + d + pad, z)];

// A circle of radius r cells on the floor projects to an ellipse of these screen radii.
export const ellipseRadii = (r: number): Pt => [r * CELL_W * Math.SQRT2, r * CELL_H * Math.SQRT2];

// Maps a 24-unit icon onto the top face: icon x runs along world x, icon y along world y.
// `size` is the icon's width in cells, centred on (cx, cy) at height z.
export function topFaceMatrix(cx: number, cy: number, z: number, size: number): string {
  const k = size / 24;
  const [ox, oy] = project(cx - size / 2, cy - size / 2, z);
  return `matrix(${round(CELL_W * k)} ${round(CELL_H * k)} ${round(-CELL_W * k)} ${round(CELL_H * k)} ${round(ox)} ${round(oy)})`;
}

// An orthogonal route on the floor between two cell points: along the longer axis first, then the other.
// Ends are trimmed by the half-extents of the two footprints so the line starts and stops at their edges.
export function route(from: Pt, to: Pt, trimFrom: number, trimTo: number, offset = 0): Pt[] {
  const [fx, fy] = from, [tx, ty] = to;
  const xFirst = Math.abs(tx - fx) >= Math.abs(ty - fy);
  const o = offset; // parallel links run `o` cells to the side of each leg
  const straight = xFirst ? fy === ty : fx === tx;
  const pts: Pt[] = straight
    ? xFirst ? [[fx, fy + o], [tx, ty + o]] : [[fx + o, fy], [tx + o, ty]]
    : xFirst ? [[fx, fy + o], [tx + o, fy + o], [tx + o, ty]] : [[fx + o, fy], [fx + o, ty + o], [tx, ty + o]];
  pts[0] = toward(pts[0], pts[1], trimFrom);
  const n = pts.length - 1;
  pts[n] = toward(pts[n], pts[n - 1], trimTo);
  return pts;
}

const toward = (a: Pt, b: Pt, dist: number): Pt => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const t = Math.min(dist, len - 0.2) / len;
  return [a[0] + dx * t, a[1] + dy * t];
};

// Screen polyline with cumulative lengths, for moving a packet a distance along it.
export type Track = { pts: Pt[]; cum: number[]; length: number };
export function track(world: Pt[], z = 0): Track {
  const pts = world.map(([x, y]) => project(x, y, z));
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, length: cum[cum.length - 1] };
}

export function pointAt(t: Track, dist: number): Pt {
  const d = Math.max(0, Math.min(t.length, dist));
  let i = 1;
  while (i < t.cum.length - 1 && t.cum[i] < d) i++;
  const seg = t.cum[i] - t.cum[i - 1] || 1;
  const k = (d - t.cum[i - 1]) / seg;
  const [ax, ay] = t.pts[i - 1], [bx, by] = t.pts[i];
  return [ax + (bx - ax) * k, ay + (by - ay) * k];
}
