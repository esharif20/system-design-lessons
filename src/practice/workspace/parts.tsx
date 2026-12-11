"use client";
// Small pieces the workspace's boards share: the phone's Add sheet, the default frame and the link
// to the next problem.
import Link from "next/link";
import type { ComponentType, Problem } from "@/src/contracts";
import { Palette } from "@/src/scenario/Palette";
import type { Frame } from "./Workspace";

const TIER: Record<Problem["tier"], string> = { warmup: "Warm-up", core: "Core", stretch: "Stretch" };

// The frame a board falls back on when the page gives none (tests, and any embed of a board).
export function frameFor(problem: Problem): Frame {
  return { id: problem.id, title: problem.title, pattern: problem.pattern.replaceAll("-", " "), tier: TIER[problem.tier], minutes: problem.minutes, brief: null };
}

// Phones hide the drawing tools; components come from this button's sheet instead.
export function PhoneAdd({ open, onOpen, palette, onAdd }: { open: boolean; onOpen: (o: boolean) => void; palette: readonly ComponentType[]; onAdd: (t: ComponentType) => void }) {
  return (
    <div className="lg:hidden">
      <button type="button" onClick={() => onOpen(true)} aria-expanded={open} className="absolute start-3 top-3 z-10 inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-grid-major bg-paper px-3 text-sm font-semibold text-accent shadow-[0_2px_8px_rgba(20,24,31,0.08)]">
        <span aria-hidden className="text-lg leading-none">+</span> Add
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close" onClick={() => onOpen(false)} className="fixed inset-0 z-40 bg-ink/20" />
          <section aria-label="Components" className="fixed inset-x-0 bottom-0 z-50 flex max-h-[65dvh] flex-col overflow-y-auto rounded-t-2xl border-t border-grid-major bg-paper pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_30px_rgba(20,24,31,0.14)]">
            <Palette sheet palette={palette} onAdd={onAdd} />
          </section>
        </>
      )}
    </div>
  );
}

export function NextProblem({ next }: { next: { id: string; title: string } }) {
  return (
    <Link href={`/practice/${next.id}`} aria-label={`Next problem: ${next.title}`} className="group flex items-center justify-between gap-3 rounded-lg border border-ink bg-paper px-4 py-3 shadow-[2px_2px_0_var(--ink)] transition-transform duration-150 hover:-translate-y-px motion-reduce:transition-none">
      <span className="grid">
        <span className="t-caption">Next problem</span>
        <span className="t-ui font-medium text-ink">{next.title}</span>
      </span>
      <span aria-hidden className="text-accent">→</span>
    </Link>
  );
}
