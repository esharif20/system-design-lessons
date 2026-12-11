"use client";
// The opening of a guided lab: one plain question, the learner's guess, and one button. Nothing runs
// until it is pressed, so the answer is theirs to check.
import type { ReactNode } from "react";
import { primary } from "@/src/ui/Button";

// `labelled`: false when the guess control carries its own "Your guess" label.
export function Question({ question, guess, run = "Run it", onRun, busy = false, note, labelled = true }: { question: ReactNode; guess: ReactNode; run?: string; onRun: () => void; busy?: boolean; note?: ReactNode; labelled?: boolean }) {
  return (
    <div className="grid gap-4">
      <p className="t-body text-ink">{question}</p>
      <div className="grid gap-1.5">
        {labelled && <p className="t-label text-ink" aria-hidden>Your guess</p>}
        {guess}
      </div>
      <button type="button" onClick={onRun} disabled={busy} className={primary()}>{run}</button>
      {note && <p className="t-caption">{note}</p>}
    </div>
  );
}
