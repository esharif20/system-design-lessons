"use client";
// "N drawn things are not in this run": what the converter left out, never dropped silently. Each
// one with an element id is a button that takes the learner to it on the board.
import { leftOutLine } from "@/src/labs/design/leftOut";

export type LeftOutItem = { elementId?: string; label: string; why: string };

export function LeftOutNote({ items, onShow }: { items: readonly LeftOutItem[]; onShow?: (elementId: string) => void }) {
  if (!items.length) return null;
  return (
    <details className="t-caption group" data-left-out>
      <summary className="cursor-pointer list-none font-medium text-[#9a3412] marker:hidden">
        <span aria-hidden className="me-1 inline-block transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none">›</span>
        {leftOutLine(items.length)}
      </summary>
      <ul className="mt-1.5 grid gap-1 ps-4">
        {items.map((x, i) => (
          <li key={x.elementId ?? i} className="flex flex-wrap items-baseline gap-x-2">
            {x.elementId && onShow ? (
              <button type="button" onClick={() => onShow(x.elementId!)} className="text-accent underline underline-offset-2 hover:text-ink">{x.label}</button>
            ) : (
              <span className="text-ink">{x.label}</span>
            )}
            <span className="text-muted">{x.why}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
