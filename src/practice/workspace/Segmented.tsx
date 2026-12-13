"use client";
// A compact segmented choice: a radio group drawn as one row of buttons, never a native select or a
// stack of radios. Arrow keys move and choose, Home and End jump, as in the ARIA radio group pattern.
import { useRef, type KeyboardEvent } from "react";

export type Option<T extends string> = { value: T; label: string; hint?: string };

export function Segmented<T extends string>({ label, options, value, onChange, size = "md", describe = true, wrap = false }: {
  label: string; // the group's accessible name
  options: readonly Option<T>[];
  value: T | undefined; // undefined: nothing chosen yet, the first option takes focus
  onChange: (v: T) => void;
  size?: "sm" | "md";
  describe?: boolean; // show the chosen option's hint under the row
  wrap?: boolean; // for long labels: they wrap, one to a row on phones, instead of being cut
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const chosen = options.find((o) => o.value === value);
  const short = options.length <= 4 && options.every((o) => o.label.length <= 32); // fit on one row of a wide screen

  function key(e: KeyboardEvent, i: number) {
    const last = options.length - 1;
    const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i === last ? 0 : i + 1)
      : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i === 0 ? last : i - 1)
      : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    if (to === null) return;
    e.preventDefault();
    onChange(options[to].value);
    refs.current[to]?.focus();
  }

  return (
    <div className={wrap ? "grid w-full gap-1.5 sm:w-auto" : "grid gap-1.5"}>
      <div role="radiogroup" aria-label={label} className={`${wrap ? `grid gap-0.5 ${short ? "sm:flex" : "sm:grid-cols-2"}` : options.length > 3 ? "grid grid-cols-2 gap-0.5" : "flex"} w-full rounded-lg border border-grid-major bg-[#f3f5f9] p-0.5`}>
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              ref={(el) => { refs.current[i] = el; }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === at ? 0 : -1}
              title={o.hint}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => key(e, i)}
              className={`min-w-0 flex-1 ${wrap ? `py-1.5 ${short ? "sm:flex-auto sm:whitespace-nowrap" : ""}` : "truncate"} rounded-md px-2 font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent motion-reduce:transition-none ${size === "sm" ? "min-h-8 text-[13px] pointer-coarse:min-h-11" : "min-h-9 text-sm pointer-coarse:min-h-11"} ${on ? "bg-paper text-ink shadow-[0_0_0_1px_var(--grid-major)]" : "text-muted hover:text-ink"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {describe && <p className="t-caption min-h-[1.45em]">{chosen?.hint ?? " "}</p>}
    </div>
  );
}
