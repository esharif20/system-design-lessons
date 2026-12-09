"use client";
import { canEnter, STEPS, STEP_LABEL, type Step } from "./steps";

export function StepRail({ current, submitted, onGo }: { current: Step; submitted: boolean; onGo: (s: Step) => void }) {
  return (
    <ol className="flex flex-wrap gap-1 text-sm" aria-label="Steps">
      {STEPS.map((s, i) => {
        const open = canEnter(s, current, submitted);
        const on = s === current;
        return (
          <li key={s}>
            <button
              type="button"
              disabled={!open}
              aria-current={on ? "step" : undefined}
              onClick={() => onGo(s)}
              className={`flex items-center gap-2 border px-3 py-1.5 transition-colors ${
                on ? "border-[#004add] bg-[#004add] text-white" : "border-neutral-300 bg-white/80 hover:border-[#004add] disabled:opacity-40 disabled:hover:border-neutral-300"
              }`}
            >
              <span className="font-mono text-xs opacity-70">{i + 1}</span>
              {STEP_LABEL[s]}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
