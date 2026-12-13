"use client";
// A coach mark: a ring round what to look at, the rest of the screen dimmed, and a card at the board's top
// right. On a phone the card docks under the tabs instead, where it covers neither board nor results.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useMedia } from "@/src/home/useMedia";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";
import { dock, union, type Rect } from "./place";

const PAD = 8;
const same = (a: readonly Rect[], b: readonly Rect[]) => a.length === b.length && a.every((r, i) => Math.abs(r.x - b[i].x) + Math.abs(r.y - b[i].y) + Math.abs(r.w - b[i].w) + Math.abs(r.h - b[i].h) < 1);

// The first visible match of each selector, followed as the board pans or a pane scrolls.
function useRects(selectors: readonly string[]): Rect[] {
  const [rects, setRects] = useState<Rect[]>([]);
  const key = selectors.join("|");
  useEffect(() => {
    let frame = 0;
    const look = () => {
      const next = key.split("|").flatMap((sel) => {
        const r = sel ? [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).find((b) => b.width > 0 && b.height > 0) : undefined;
        return r ? [{ x: r.x, y: r.y, w: r.width, h: r.height }] : [];
      });
      setRects((prev) => (same(prev, next) ? prev : next));
      frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
  }, [key]);
  return rects;
}

// A pane can reach the edge of the screen; its ring stays inside it.
function onScreen(r: Rect | null): Rect | null {
  if (!r) return null;
  const [x, y] = [Math.max(r.x, 3), Math.max(r.y, 3)];
  return { x, y, w: Math.max(0, Math.min(r.x + r.w, window.innerWidth - 3) - x), h: Math.max(0, Math.min(r.y + r.h, window.innerHeight - 3) - y) };
}

const NONE: readonly string[] = [];
const BOARD = ["canvas.interactive"];
const PANEL = ["#inspector"]; // the details panel, while it is open over the board
const AVOID = [".App-toolbar", ".main-menu-trigger", "[data-read-back] section"];

// The window's size, so a card placed by it moves when the window changes.
const onResize = (fn: () => void) => {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
};
function useWindow(): { w: number; h: number } {
  const size = useSyncExternalStore(onResize, () => `${window.innerWidth}x${window.innerHeight}`, () => "1440x900");
  const [w, h] = size.split("x").map(Number);
  return { w, h };
}

export function Coach({ targets, dim = true, path = false, done, inDialog = false, clearOf = NONE, reduced, children }: {
  inDialog?: boolean; // drawn in an open dialog: placed by the window, clear of its targets
  clearOf?: readonly string[]; // and of these
  targets: readonly string[];
  dim?: boolean;
  path?: boolean; // draw the way from the first target to the second
  done?: readonly string[]; // the two boxes of an arrow that has just gone in: its way, now solid
  reduced: boolean;
  children: ReactNode;
}) {
  const wide = useMedia("(min-width: 1024px)");
  const view = useWindow();
  const rects = useRects(targets);
  const at = union(rects);
  const [doneA, doneB] = useRects(done ?? NONE);
  const board = useRects(BOARD)[0];
  const panel = useRects(PANEL)[0];
  const avoid = useRects(inDialog ? clearOf : AVOID);
  const card = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 320, h: 240 });
  useLayoutEffect(() => {
    const el = card.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setSize({ w: el.offsetWidth, h: el.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padded = (r: Rect | null) => r && { x: r.x - PAD, y: r.y - PAD, w: r.w + 2 * PAD, h: r.h + 2 * PAD };
  const ring = onScreen(padded(at));
  const room = board ?? { x: 0, y: 0, ...view };
  const pos = wide && inDialog ? dock(size, { x: 0, y: 0, ...view }, view, [...(at ? [at] : []), ...avoid]) : wide ? dock(size, panel ? { ...room, w: Math.min(room.w, panel.x - room.x) } : room, view, avoid) : null;
  const ease = reduced ? "" : "transition-[left,top,width,height] duration-300 ease-(--ease-out)";
  const [a, b] = rects;
  return (
    <>
      {path && <Pair rects={rects} dim={dim && !panel} />}
      {ring && !path && <div aria-hidden data-spot className={`pointer-events-none fixed z-[61] rounded-xl ${ease}`} style={{ left: ring.x, top: ring.y, width: ring.w, height: ring.h, boxShadow: `0 0 0 2px var(--accent)${dim && !panel ? ", 0 0 0 9999px rgb(20 24 31 / 0.28)" : ""}` }} />}
      {path && !done && a && b && <Way key={targets.join()} a={a} b={b} reduced={reduced} />}
      {done && doneA && doneB && <Way a={doneA} b={doneB} reduced={reduced} solid />}
      <div ref={card} data-coach className={wide ? "fixed z-[62] max-h-[calc(100dvh-2rem)] w-80 overflow-y-auto rounded-[10px] shadow-[0_1px_2px_rgba(20,24,31,0.06),0_16px_40px_-16px_rgba(20,24,31,0.28)]" : `${inDialog ? "sticky bottom-0 border-t" : "relative shrink-0 border-b"} z-[62] border-grid-major bg-paper`} style={pos ? { left: pos.x, top: pos.y } : undefined}>
        {wide ? <SpotlightCard theme="light" spotlightColor="rgba(0, 74, 221, 0.12)" className="rounded-[10px]" style={{ padding: "1.125rem 1.25rem 1.25rem" }}>{children}</SpotlightCard> : <div className="px-4 py-3">{children}</div>}
      </div>
    </>
  );
}

// A ring round each of the two boxes, not one round both: what lies between them is not the step's.
function Pair({ rects, dim }: { rects: readonly Rect[]; dim: boolean }) {
  // The two boxes, then the handle and any note, which are lit but not ringed.
  const holes = rects.map((r, i) => {
    const pad = i < 2 ? PAD : 2;
    return { x: r.x - pad, y: r.y - pad, width: r.w + 2 * pad, height: r.h + 2 * pad, rx: i < 2 ? 12 : r.h / 2 + pad };
  });
  if (!holes.length) return null;
  return (
    <svg aria-hidden className="pointer-events-none fixed inset-0 z-[61] size-full">
      {dim && (
        <>
          <mask id="pair-holes"><rect width="100%" height="100%" fill="#fff" />{holes.map((h, i) => <rect key={i} {...h} fill="#000" />)}</mask>
          <rect width="100%" height="100%" fill="rgb(20 24 31 / 0.28)" mask="url(#pair-holes)" />
        </>
      )}
      {holes.slice(0, 2).map((h, i) => <rect key={i} data-spot {...h} fill="none" stroke="var(--accent)" strokeWidth="2.5" />)}
    </svg>
  );
}

// The arrow to draw, from the edge of one box to the edge of the other: dotted until it is drawn, with a
// pointer that drags along it once.
function Way({ a, b, reduced, solid = false }: { a: Rect; b: Rect; reduced: boolean; solid?: boolean }) {
  const [ax, ay, bx, by] = [a.x + a.w / 2, a.y + a.h / 2, b.x + b.w / 2, b.y + b.h / 2];
  const [dx, dy] = [bx - ax, by - ay];
  const out = (r: Rect) => Math.min(dx ? r.w / 2 / Math.abs(dx) : Infinity, dy ? r.h / 2 / Math.abs(dy) : Infinity);
  const [t0, t1] = [out(a), 1 - out(b)];
  if (t1 <= t0) return null;
  const p = (t: number) => ({ x: ax + dx * t, y: ay + dy * t });
  const [s, e] = [p(t0), p(t1)];
  return (
    <svg aria-hidden data-way={solid ? "solid" : "ghost"} className="pointer-events-none fixed inset-0 z-[61] size-full">
      <defs><marker id={solid ? "way-done" : "way-head"} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto"><path d="M0 0 10 5 0 10z" fill="var(--accent)" /></marker></defs>
      <line x1={s.x} y1={s.y} x2={e.x} y2={e.y} stroke="var(--accent)" strokeWidth={solid ? 4 : 3} strokeLinecap="round" pathLength={solid ? 1 : undefined} strokeDasharray={solid ? "1 1" : "1 9"} markerEnd={`url(#${solid ? "way-done" : "way-head"})`}>
        {solid && !reduced && <animate attributeName="stroke-dashoffset" from="1" to="0" dur="0.45s" calcMode="spline" keyTimes="0;1" keySplines="0.16 1 0.3 1" fill="freeze" />}
      </line>
      {!solid && !reduced && (
        <g data-pointer opacity="0">
          <path d="M0 0v17l4.2-3.8 2.8 6.3 2.9-1.3-2.8-6.2h5.7z" fill="var(--ink)" stroke="var(--paper)" strokeWidth="1.5" strokeLinejoin="round" />
          <animateMotion path={`M${s.x} ${s.y}L${e.x} ${e.y}`} begin="0.7s" dur="1.5s" calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.4 0 0.2 1" fill="freeze" />
          <animate attributeName="opacity" begin="0.5s" dur="2.1s" values="0;1;1;0" keyTimes="0;0.1;0.85;1" fill="freeze" />
        </g>
      )}
    </svg>
  );
}
