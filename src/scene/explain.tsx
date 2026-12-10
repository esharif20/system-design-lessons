"use client";
// Blocks explain themselves (GH-56). Tier 1: hover or focus lights a block and its links and shows
// one line. Tier 2: a 300 ms dwell, a click, a tap or Enter grows a card with up to three
// sentences, the block's number this step and the book section. One block at a time, across every
// stage on the page, so the state lives here and not in a stage.
import { AnimatePresence, motion } from "motion/react";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { citation } from "@/src/explainer/parse";
import { format } from "./bind";
import { placeCard, type Rect4, type Side } from "./explainPlace";
import type { Chip, Entity, Explain, View } from "./types";

export const DWELL_MS = 300;
const LEAVE_MS = 120; // time to cross from a block to its label or card without losing it
const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export type Active = { key: string; open: boolean; pinned: boolean; byKey: boolean };

let active: Active | null = null;
const listeners = new Set<() => void>();
let dwell: ReturnType<typeof setTimeout> | undefined;
let leaving: ReturnType<typeof setTimeout> | undefined;

function stopTimers() {
  clearTimeout(dwell);
  clearTimeout(leaving);
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  closeExplain();
  e.preventDefault();
}
function onPointerDown(e: PointerEvent) {
  const own = e.target instanceof Element && e.target.closest("[data-explain]")?.getAttribute("data-explain");
  if (active && own !== active.key) closeExplain();
}

function set(next: Active | null) {
  if (!!next !== !!active && typeof document !== "undefined") {
    const wire = next ? "addEventListener" : "removeEventListener";
    document[wire]("keydown", onKeyDown as EventListener);
    document[wire]("pointerdown", onPointerDown as EventListener, true);
  }
  active = next;
  for (const cb of listeners) cb();
}

export function closeExplain(prefix?: string) {
  if (prefix && !active?.key.startsWith(`${prefix}:`)) return;
  stopTimers();
  set(null);
}

// What a block, its label and its card do with the pointer. Touch has no hover: a tap is a click.
export const explainHandlers = (key: string) => ({
  onPointerEnter: (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    stopTimers();
    if (active?.key !== key) set({ key, open: false, pinned: false, byKey: false });
    if (!active!.open) dwell = setTimeout(() => set({ key, open: true, pinned: false, byKey: false }), DWELL_MS);
  },
  onPointerLeave: (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || active?.key !== key) return;
    stopTimers();
    leaving = setTimeout(() => set(null), LEAVE_MS);
  },
});

// A first click opens (or pins a card the dwell opened); a second click closes it.
export function clickExplain(key: string, byKey = false) {
  stopTimers();
  set(active?.key === key && active.pinned ? null : { key, open: true, pinned: true, byKey });
}
export function focusExplain(key: string) {
  if (active?.key === key) return;
  stopTimers();
  set({ key, open: false, pinned: false, byKey: true });
}
export function blurExplain(key: string) {
  if (active?.key === key) closeExplain();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
};
// The block of this stage that is lit, if any.
export function useActive(prefix: string): { id: string; state: Active } | null {
  const state = useSyncExternalStore(subscribe, () => active, () => null);
  return state?.key.startsWith(`${prefix}:`) ? { id: state.key.slice(prefix.length + 1), state } : null;
}

// The block's own numbers in this step: its tag, its chip, or how busy it is.
export function liveFacts(e: Entity, view: View, chips: Chip[] = []): string[] {
  const out: string[] = [];
  const tag = view.tags[e.id];
  if (tag && /\d/.test(tag)) out.push(tag);
  const chip = chips.find((c) => c.id === e.id);
  const util = view.util[e.id];
  if (chip) out.push(`${chip.label}: ${chip.value}`);
  else if (util !== undefined) out.push(`${format(util, "pct")} busy`);
  return out;
}

const rect = (r: DOMRect): Rect4 => ({ x: r.left, y: r.top, w: r.width, h: r.height });

// Where a popover may sit: inside its stage, so it never covers the step's chips or stepper; a
// stage too small for it (the book page's map) gives it the viewport instead.
function boundsFor(stage: Element, w: number, h: number): Rect4 {
  const EDGE = 8;
  const bar = document.querySelector<HTMLElement>(".scn-bottombar")?.offsetHeight ?? 0;
  const view = { x: EDGE, y: EDGE, w: document.documentElement.clientWidth - EDGE * 2, h: window.innerHeight - bar - EDGE * 2 };
  const s = stage.getBoundingClientRect();
  const x = Math.max(view.x, s.left + EDGE), y = Math.max(view.y, s.top + EDGE);
  const inner = { x, y, w: Math.min(view.x + view.w, s.right - EDGE) - x, h: Math.min(view.y + view.h, s.bottom - EDGE) - y };
  return inner.w >= w && inner.h >= h ? inner : view;
}

type PopoverProps = {
  id: string;
  explainKey: string;
  explain: Explain;
  facts: string[];
  open: boolean;
  fade: boolean; // reduced motion, or opened from the keyboard: no growth
  anchor: () => Element | null; // the block's box on screen
  stage: () => Element | null;
};

// One side order for the title and the full card: the card is placed once, at its full size, and
// the text grows into room already kept for it, so it never jumps when it opens.
const SIDES: Side[] = ["right", "left", "below", "above"];

function Popover({ id, explainKey, explain, facts, open, fade, anchor, stage }: PopoverProps) {
  const el = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLDivElement>(null);
  // The position is written to the DOM, not to state: it follows scrolling without a render.
  useLayoutEffect(() => {
    const place = () => {
      const box = el.current, a = anchor(), s = stage();
      if (!box || !a || !s) return;
      // The rest of the text is always laid out, folded or part-way open: place for its full height,
      // so the spot chosen for the title is the spot the open card keeps.
      const m = more.current;
      const w = box.offsetWidth, h = box.offsetHeight + (m ? m.scrollHeight - m.offsetHeight : 0);
      const at = placeCard(rect(a.getBoundingClientRect()), { w, h }, boundsFor(s, w, h), SIDES);
      box.style.left = `${at.x}px`;
      box.style.top = `${at.y}px`;
      box.dataset.side = at.side;
      box.style.setProperty("--origin", `${at.originX}px ${at.originY}px`);
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  });
  const from = fade ? { opacity: 0 } : { opacity: 0, scale: 0.97 };
  return (
    <div ref={el} className="scn-explain" data-open={open || undefined} data-explain={explainKey} {...explainHandlers(explainKey)}>
      <motion.div
        id={id}
        role="tooltip"
        className="scn-explain-card"
        style={{ transformOrigin: "var(--origin)" }}
        initial={from}
        animate={fade ? { opacity: 1 } : { opacity: 1, scale: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.12, ease: EASE_OUT } }}
        transition={{ duration: 0.15, ease: EASE_OUT }}
      >
        <p className="scn-explain-line">{explain.line}</p>
        <div className="scn-explain-more" aria-hidden={!open}>
          <div ref={more}>
            {explain.why.map((s) => <p key={s}>{s}</p>)}
            {facts.length > 0 && <p className="scn-explain-fact num">{facts.join(" · ")}</p>}
            <p className="scn-explain-ref">{explain.ref ? citation(explain.ref) : "Our explanation, not the book’s"}</p>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

const never = () => () => {};

// Portalled to the body so a stage's overflow cannot clip it.
export function ExplainLayer(props: PopoverProps | { id: null }) {
  const client = useSyncExternalStore(never, () => true, () => false);
  if (!client) return null;
  return createPortal(
    <AnimatePresence>
      {props.id !== null && <Popover key={props.explainKey} {...props} />}
    </AnimatePresence>,
    document.body,
  );
}
