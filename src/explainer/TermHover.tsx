"use client";

import { useRef } from "react";
import { citation, type Terms } from "./parse";

// A book term in the prose: underlined, with our own definition and the page on hover or focus.
// The card is clamped inside the viewport on both sides, so a narrow screen never clips or scrolls it.
export function TermHover({ text, term }: { text: string; term: Terms[number] | null }) {
  const card = useRef<HTMLSpanElement>(null);
  if (!term) return <strong>{text}</strong>;
  const fit = () => {
    const el = card.current;
    if (!el) return;
    el.style.transform = "";
    const EDGE = 12;
    const r = el.getBoundingClientRect();
    const over = r.right - (window.innerWidth - EDGE);
    const shift = over > 0 ? -over : 0;
    // After moving left, never past the left edge (a card wider than the screen pins to it).
    const dx = r.left + shift < EDGE ? EDGE - r.left : shift;
    if (dx) el.style.transform = `translateX(${dx}px)`;
  };
  return (
    <span className="group relative inline-block" onMouseEnter={fit} onFocus={fit}>
      <button type="button" onClick={fit} className="cursor-help border-b border-dashed border-accent font-semibold text-ink">{text}</button>
      <span ref={card} role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-20 mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-neutral-200 bg-white p-3 text-left font-sans text-sm font-normal not-italic leading-snug text-ink shadow-lg opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <span className="block">{term.definitionMd}</span>
        <span className="num mt-2 block text-xs text-muted">{citation(term.ref)}</span>
      </span>
    </span>
  );
}
