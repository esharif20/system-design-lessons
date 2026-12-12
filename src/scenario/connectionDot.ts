// Where the dot on the middle of one side of a box goes, in screen pixels from the box's corner, and how
// wide its press area is. On a box too small to spare the room, the dot is smaller and sits just outside
// the edge, so the whole box can still be dragged.
const ROOM = 64; // the shorter side, on screen, below which dots on the edge leave too little to grab

export function connectionDot(box: { w: number; h: number }, zoom: number, fx: number, fy: number): { x: number; y: number; size: number } {
  const [w, h] = [box.w * zoom, box.h * zoom];
  const small = Math.min(w, h) < ROOM;
  const size = small ? 12 : 16;
  const out = small ? size / 2 : 0;
  // 0 is the near side, 1 the far one, and a half the middle, which does not move.
  return { x: w * fx + Math.sign(fx - 0.5) * out, y: h * fy + Math.sign(fy - 0.5) * out, size };
}
