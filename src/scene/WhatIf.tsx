"use client";

// "What if" (GH-73): a segmented control under the stage that switches the step to another mechanism
// the book describes, or breaks one part. The option is already bound (bind.ts bindWhatIf); this
// lays it over the step and marks the chips that moved, so the existing chip-change cue shows them.
import { useRef } from "react";
import type { StepState } from "./types";

// The step as drawn with option `choice` (null: the step as written). Chips that differ from the
// step's own carry `changed`, so they flash as they do on a step change.
export function applyWhatIf(step: StepState, choice: string | null): StepState {
  const o = choice ? step.whatIf?.options.find((x) => x.id === choice) : undefined;
  if (!o) return step;
  const { id: _id, label: _label, note: _note, ref: _ref, ours: _ours, chips, ...view } = o;
  return {
    ...step,
    ...view,
    chips: chips.map((c) => {
      const base = step.chips.find((b) => b.id === c.id);
      return { ...c, changed: !base || base.value !== c.value, ...(base ? { before: base.raw } : {}) };
    }),
  };
}

export function WhatIfControl({ whatIf, choice, onChoose }: {
  whatIf: NonNullable<StepState["whatIf"]>;
  choice: string | null;
  onChoose: (id: string | null) => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  const all = [{ id: null, label: whatIf.base }, ...whatIf.options.map((o) => ({ id: o.id as string | null, label: o.label }))];
  const at = Math.max(0, all.findIndex((x) => x.id === choice));

  // A radiogroup: arrows move and choose, Home and End jump. The page's step keys stay out of it.
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const n = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : step ? (at + step + all.length) % all.length : -1;
    if (n < 0) return;
    onChoose(all[n].id);
    (group.current?.children[n] as HTMLElement | undefined)?.focus();
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="scn-whatif">
      <div className="scn-whatif-row">
        <span className="scn-whatif-label" id="scn-whatif-label">{whatIf.label}</span>
        <div ref={group} className="scn-seg" role="radiogroup" aria-labelledby="scn-whatif-label" onKeyDown={onKey}>
          {all.map((x, k) => (
            <button
              key={x.id ?? "base"}
              type="button"
              role="radio"
              aria-checked={k === at}
              tabIndex={k === at ? 0 : -1}
              className="scn-seg-btn"
              data-base={x.id === null || undefined}
              onClick={() => onChoose(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// The step panel's head while an option is chosen: what the stage shows now, and that the step's own
// text below describes the step as written.
export function WhatIfShowing({ whatIf, choice }: { whatIf: NonNullable<StepState["whatIf"]>; choice: string | null }) {
  const picked = whatIf.options.find((o) => o.id === choice);
  if (!picked) return null;
  return (
    <div className="scn-showing" aria-live="polite" key={picked.id}>
      <span className="scn-showing-label">Showing: {picked.label}</span>
      <p className="scn-whatif-note">
        {picked.note}{" "}
        <span className="scn-whatif-src">{picked.ref ? `Book: ${picked.ref.section}` : "Our example"}</span>
      </p>
      <p className="scn-showing-base">The text below describes {whatIf.base}.</p>
    </div>
  );
}
