"use client";
import { useState } from "react";
import { canEnter, STEPS, STEP_LABEL, type Step } from "./steps";

// Wide screens show all eight steps. A phone shows where you are ("4 of 8 · Draw") over a progress
// bar, and a tap opens the list, so no step is clipped off the edge next to the timer.
export function StepRail({ current, submitted, onGo }: { current: Step; submitted: boolean; onGo: (s: Step) => void }) {
  const [open, setOpen] = useState(false);
  const at = STEPS.indexOf(current);
  return (
    <>
      <div className="relative min-w-0 flex-1 sm:hidden">
        <button type="button" aria-expanded={open} aria-controls="step-list" onClick={() => setOpen((o) => !o)} className="flex w-full min-w-0 flex-col gap-1.5 rounded-lg px-2 py-1 text-left active:scale-[0.98]">
          <span className="truncate text-sm font-semibold">
            <span className="font-mono tabular-nums">{at + 1} of {STEPS.length}</span> · {STEP_LABEL[current]}
            <span aria-hidden className="ms-1 text-neutral-500">▾</span>
          </span>
          <span className="block h-1 overflow-hidden rounded-full bg-neutral-200" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={at + 1} aria-label="Step progress">
            <span className="block h-full rounded-full bg-[#004add] transition-[width] duration-200 ease-out" style={{ width: `${((at + 1) / STEPS.length) * 100}%` }} />
          </span>
        </button>
        {open && (
          <ol id="step-list" className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-neutral-200 bg-white p-1 shadow-lg" aria-label="Steps">
            {STEPS.map((s, i) => (
              <li key={s}>
                <button type="button" disabled={!canEnter(s, current, submitted)} aria-current={s === current ? "step" : undefined} onClick={() => { setOpen(false); onGo(s); }} className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-start text-base disabled:opacity-40 ${s === current ? "bg-[#004add] text-white" : "hover:bg-neutral-100"}`}>
                  <span className="w-4 font-mono text-sm tabular-nums opacity-70">{i + 1}</span>
                  {STEP_LABEL[s]}
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <ol className="hidden min-w-0 flex-nowrap gap-1 overflow-x-auto text-sm sm:flex" aria-label="Steps">
        {STEPS.map((s, i) => {
          const can = canEnter(s, current, submitted);
          const on = s === current;
          return (
            <li key={s} className="shrink-0">
              <button
                type="button"
                disabled={!can}
                aria-current={on ? "step" : undefined}
                onClick={() => onGo(s)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${
                  on ? "border-[#004add] bg-[#004add] text-white" : "border-neutral-200 bg-white hover:border-[#004add] disabled:opacity-40 disabled:hover:border-neutral-200"
                }`}
              >
                <span className="font-mono text-xs tabular-nums opacity-70">{i + 1}</span>
                <span className={on ? "" : "max-lg:sr-only"}>{STEP_LABEL[s]}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
