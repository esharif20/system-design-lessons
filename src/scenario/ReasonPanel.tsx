"use client";
import { DictateButton } from "./DictateButton";

export const NOTES_MAX = 4000;

export function ReasonPanel({ notes, onNotes }: { notes: string; onNotes: (t: string) => void }) {
  return (
    <section className="mt-6 border-t border-neutral-300 pt-4" aria-labelledby="overall-notes">
      <h2 id="overall-notes" className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">Reason about the design</h2>
      <p className="mt-1 text-sm text-neutral-600">Say why you chose this shape and what would break it. Component notes go in each component's zoomed view.</p>
      <textarea value={notes} onChange={(e) => onNotes(e.target.value.slice(0, NOTES_MAX))} rows={10} aria-label="Overall reasoning" className="mt-3 w-full border border-neutral-300 bg-white p-2 text-sm" />
      <div className="flex items-start justify-between text-xs text-neutral-500">
        <span className="font-mono">{notes.length}/{NOTES_MAX}</span>
        <DictateButton value={notes} onChange={onNotes} max={NOTES_MAX} label="the overall reasoning" />
      </div>
    </section>
  );
}
