// GH-121 and GH-123: the view that frames a drawing in the middle of the largest space nothing lies over,
// and the short move there.
export type View = { scrollX: number; scrollY: number; zoom: number };
export type Rect = { x: number; y: number; w: number; h: number };
const PHONE = 730; // below this the boxes get less room round them
const MAX = 1.25; // a small drawing on a large screen grows a little, and no more
const GAP = 12; // between what lies over the board and the space beside it

// What can lie over the board: its own menu, tools and zoom, the list of paths, the tour's card and the
// details panel. Found by what they are on the page, as half of them are Excalidraw's.
export const PATHS = "[data-read-back] section"; // the list of paths
const COVERS = [".App-toolbar", ".main-menu-trigger", ".zoom-actions", ".undo-redo-buttons", ".help-icon", ".mobile-misc-tools-container", ".App-bottom-bar .App-toolbar-content", "[data-board-tools]", PATHS, "[data-coach]", "#inspector", "[data-sheet]"];
const CARD = 352; // the tour's card changes height from step to step: this much is kept for it, so the view holds still.
// A narrow board cannot spare it.
// In pixels from the board's corner, and only the part that is over the board.
export function coversOf(board: HTMLElement, without = ""): Rect[] {
  const b = board.getBoundingClientRect();
  const free = Math.min(b.right, document.querySelector("#inspector")?.getBoundingClientRect().left || b.right) - b.left;
  return COVERS.filter((sel) => sel !== without).flatMap((sel) => [...document.querySelectorAll(sel)]).flatMap((el) => {
    const r = el.getBoundingClientRect();
    const bottom = el.matches("[data-coach]") && free >= 900 ? Math.max(r.bottom, r.top + CARD) : r.bottom;
    const [x, y, x1, y1] = [Math.max(r.left, b.left), Math.max(r.top, b.top), Math.min(r.right, b.right), Math.min(bottom, b.bottom)];
    return r.width && x1 > x && y1 > y ? [{ x: x - b.left, y: y - b.top, w: x1 - x, h: y1 - y }] : [];
  });
}

export function fitBoxes(boxes: readonly Rect[], board: { width: number; height: number }, covers: readonly Rect[] = []): View | null {
  if (!boxes.length || !board.width || !board.height) return null;
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const w = Math.max(...boxes.map((b) => b.x + b.w)) - x0 || 1, h = Math.max(...boxes.map((b) => b.y + b.h)) - y0 || 1;
  // Above the boxes there is room for a busy badge; below and beside them, for the label of each.
  const pad = board.width < PHONE ? { top: 36, bottom: 28, side: 24 } : { top: 36, bottom: 40, side: 44 };
  const zoomIn = (r: Rect) => Math.min(MAX, (r.w - 2 * pad.side) / w, (r.h - pad.top - pad.bottom) / h);
  const all = { x: 0, y: 0, w: board.width, h: board.height };
  // A row of tools along the top or bottom takes its whole row, so the drawing is not pushed to one side of it.
  const row = (c: Rect) => c.h <= 60 && (c.y < 30 || c.y + c.h > all.h - 30);
  // Of spaces that show the drawing as large, the roomiest.
  let best = all;
  let most = -Infinity;
  for (const r of spaces(all, covers.map((c) => (row(c) ? { ...c, x: 0, w: all.w } : { x: c.x - GAP, y: c.y - GAP, w: c.w + 2 * GAP, h: c.h + 2 * GAP })))) {
    const score = zoomIn(r) + (r.w * r.h) / (all.w * all.h) / 1000;
    if (score > most) [best, most] = [r, score];
  }
  if (zoomIn(best) < 0.12) best = all; // nowhere is of use: better partly covered than too small to see
  const zoom = Math.max(0.1, zoomIn(best));
  return { zoom, scrollX: (best.x + (best.w - w * zoom) / 2) / zoom - x0, scrollY: (best.y + pad.top + (best.h - pad.top - pad.bottom - h * zoom) / 2) / zoom - y0 };
}

// What gives way when the design does not fit at a readable size, `least`: the list of paths folds to its
// title, then the results close. What the learner has just opened stays: `asked` for the list, and
// results only close when the board got `narrower`, never as they open.
export function makeRoom(zoom: { withList: number; without: number }, least: number, { asked, narrower }: { asked: boolean; narrower: boolean }): { list: boolean; results: boolean } {
  if (zoom.withList >= least) return { list: true, results: true };
  if (asked) return { list: true, results: false };
  return { list: false, results: zoom.without >= least || !narrower };
}

// Every rectangle of the board between edges of what covers it that none of them reaches into.
function spaces(all: Rect, covers: readonly Rect[]): Rect[] {
  const cut = (from: number, to: number, edges: number[]) => [...new Set([from, to, ...edges.filter((e) => e > from && e < to)])].sort((a, b) => a - b);
  const xs = cut(0, all.w, covers.flatMap((c) => [c.x, c.x + c.w]));
  const ys = cut(0, all.h, covers.flatMap((c) => [c.y, c.y + c.h]));
  const out: Rect[] = [];
  for (const [i, x] of xs.entries()) for (const x1 of xs.slice(i + 1)) {
    const inWay = covers.filter((c) => c.x < x1 && c.x + c.w > x);
    for (const [j, y] of ys.entries()) for (const y1 of ys.slice(j + 1)) if (!inWay.some((c) => c.y < y1 && c.y + c.h > y)) out.push({ x, y, w: x1 - x, h: y1 - y });
  }
  return out;
}

// Moves the view over `ms`; 0 puts it there at once. Returns what stops it.
export function glide(from: View, to: View, ms: number, set: (v: View) => void): () => void {
  if (!ms) {
    set(to);
    return () => {};
  }
  const start = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / ms));
    const k = 1 - (1 - t) ** 3;
    const mix = (a: number, b: number) => a + (b - a) * k;
    set(t === 1 ? to : { scrollX: mix(from.scrollX, to.scrollX), scrollY: mix(from.scrollY, to.scrollY), zoom: mix(from.zoom, to.zoom) });
    if (t < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}
