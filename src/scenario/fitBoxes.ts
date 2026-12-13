// GH-121: the view that shows a set of boxes with a margin, clear of the board's own tools and of
// anything lying over it, and the short move there.
export type View = { scrollX: number; scrollY: number; zoom: number };
type Rect = { x: number; y: number; w: number; h: number };
const PHONE = 730; // below this Excalidraw has no toolbar along the top in the tour

export function fitBoxes(boxes: readonly Rect[], board: { width: number; height: number }, clear: { right?: number; bottom?: number } = {}): View | null {
  if (!boxes.length || !board.width || !board.height) return null;
  const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
  const w = Math.max(...boxes.map((b) => b.x + b.w)) - x0, h = Math.max(...boxes.map((b) => b.y + b.h)) - y0;
  const small = board.width < PHONE;
  // Above the boxes there is room for a busy badge; below them, for the chip that says what each is.
  const top = small ? 36 : 96;
  const left = small ? 28 : 40;
  const width = Math.max(board.width - left * 2 - (clear.right ?? 0), 80);
  const height = Math.max(board.height - top - (small ? 28 : 84) - (clear.bottom ?? 0), 60);
  const zoom = Math.max(0.1, Math.min(1, width / w, height / h));
  return { zoom, scrollX: (left + (width - w * zoom) / 2) / zoom - x0, scrollY: (top + (height - h * zoom) / 2) / zoom - y0 };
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
