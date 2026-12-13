// What is under the pointer, for an overlay that takes no pointer events of its own, so every drag, pinch
// and wheel reaches the board below. Hover shows it; a tap keeps it until a second tap, or one elsewhere.
import { useEffect, useRef, useState } from "react";

// `under`: the key of what is at this place in the board, or null. Put `root` on the overlay's element.
export function usePeek<E extends HTMLElement>(under: (x: number, y: number) => string | null) {
  const [tip, setTip] = useState<{ key: string; held: boolean } | null>(null);
  const root = useRef<E>(null);
  const find = useRef(under);
  useEffect(() => { find.current = under; });
  useEffect(() => {
    // The first element around the overlay that takes the pointer: the board itself.
    let host = root.current?.parentElement;
    while (host?.classList.contains("pointer-events-none")) host = host.parentElement;
    if (!host) return;
    const board = host;
    let down: [number, number] | null = null;
    const at = (e: PointerEvent) => { const r = board.getBoundingClientRect(); return find.current(e.clientX - r.left, e.clientY - r.top); };
    const press = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const key = at(e);
      setTip((t) => (t?.held || t?.key === key ? t : key ? { key, held: false } : null));
    };
    // A press that moved was a drag.
    const lift = (e: PointerEvent) => {
      const still = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6;
      down = null;
      if (!still) return;
      const key = at(e);
      setTip((t) => (key && !(t?.held && t.key === key) ? { key, held: true } : null));
    };
    const leave = () => setTip((t) => (t?.held ? t : null));
    board.addEventListener("pointerdown", press, true);
    board.addEventListener("pointermove", move, true);
    board.addEventListener("pointerup", lift, true);
    board.addEventListener("pointerleave", leave);
    return () => {
      board.removeEventListener("pointerdown", press, true);
      board.removeEventListener("pointermove", move, true);
      board.removeEventListener("pointerup", lift, true);
      board.removeEventListener("pointerleave", leave);
    };
  }, []);
  return { root, peek: tip?.key ?? null, focusOn: (key: string | null) => setTip(key ? { key, held: false } : null) };
}
