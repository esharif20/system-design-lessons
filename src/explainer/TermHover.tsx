"use client";

import { useRef } from "react";
import { citation, type Terms } from "./parse";

// A book term in the prose: underlined, with our own definition and the page on hover or focus.
// The card is nudged left when it would run off the right edge, so a narrow screen never scrolls sideways.
export function TermHover({ text, term }: { text: string; term: Terms[number] | null }) {
  const card = useRef<HTMLSpanElement>(null);
  if (!term) return <strong>{text}</strong>;
  const fit = () => {
    const el = card.current;
    if (!el) return;
    el.style.transform = "";
    const over = el.getBoundingClientRect().right - (window.innerWidth - 24);
    if (over > 0) el.style.transform = `translateX(${-over}px)`;
  };
  return (
    <span className="group relative inline-block" onMouseEnter={fit} onFocus={fit}>
      <button type="button" className="cursor-help border-b border-dashed border-accent font-semibold text-ink">{text}</button>
      <span ref={card} role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-20 mt-1 w-64 max-w-[calc(100vw-1.5rem)] border border-ink bg-paper p-3 text-left text-sm font-normal opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <span className="block">{term.definitionMd}</span>
        <span className="num mt-2 block text-xs text-muted">{citation(term.ref)}</span>
      </span>
    </span>
  );
}
