"use client";
// A lab term in the text: dashed underline, our definition on hover or focus (the lesson's TermHover
// pattern), and on its first use in a panel the one-line plain gloss beside it.
import { useRef } from "react";
import { termOf } from "@/src/labs/glossary";

export function Jargon({ term, children, gloss = false }: { term: string; children?: React.ReactNode; gloss?: boolean }) {
  const card = useRef<HTMLSpanElement>(null);
  const t = termOf(term);
  if (!t) return <>{children ?? term}</>;
  // Keep the card inside the viewport on both sides, so a phone never clips it.
  const fit = () => {
    const el = card.current;
    if (!el) return;
    el.style.transform = "";
    const r = el.getBoundingClientRect();
    const over = r.right - (window.innerWidth - 12);
    const dx = r.left + (over > 0 ? -over : 0) < 12 ? 12 - r.left : over > 0 ? -over : 0;
    if (dx) el.style.transform = `translateX(${dx}px)`;
  };
  return (
    <>
      <span className="group relative inline-block" onMouseEnter={fit} onFocus={fit}>
        <button type="button" onClick={fit} className="cursor-help border-b border-dashed border-accent text-inherit">{children ?? t.term}</button>
        <span ref={card} role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-20 mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-grid-major bg-paper p-3 text-left text-sm font-normal leading-snug text-ink opacity-0 shadow-lg transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 motion-reduce:transition-none">
          {t.definition}
        </span>
      </span>
      {gloss && <span className="text-muted"> ({t.gloss})</span>}
    </>
  );
}
