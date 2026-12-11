"use client";
// Controls shared by the lab panels, drawn like the practice workspace's: a segmented choice for a
// few options and a stepper (minus, the value, plus) for an ordered list, never a native select,
// slider or checkbox. Metric tiles say in plain words what a number means and colour only what
// changed since the last run, so a glance shows what the last change did.
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Segmented } from "@/src/practice/workspace/Segmented";

// Short options sit in one segmented row; long ones (a query's description) stack, one per line, so
// none is cut short.
export function Choice<T extends string>({ label, options, value, onChange, hint }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; hint?: ReactNode }) {
  const long = options.some((o) => o.label.length > 16);
  return (
    <div className="grid gap-2">
      <p className="t-label text-ink" aria-hidden>{label}</p>
      {long ? <Stacked label={label} options={options} value={value} onChange={onChange} /> : <Segmented label={label} options={options} value={value} onChange={onChange} describe={false} />}
      {hint && <p className="t-caption">{hint}</p>}
    </div>
  );
}

function Stacked<T extends string>({ label, options, value, onChange }: { label: string; options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const key = (e: KeyboardEvent, i: number) => {
    const to = e.key === "ArrowDown" || e.key === "ArrowRight" ? (i + 1) % options.length : e.key === "ArrowUp" || e.key === "ArrowLeft" ? (i - 1 + options.length) % options.length : null;
    if (to === null) return;
    e.preventDefault();
    onChange(options[to].value);
    refs.current[to]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-0.5 rounded-lg border border-grid-major bg-[#f3f5f9] p-0.5">
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => onChange(o.value)} onKeyDown={(e) => key(e, i)} className={`flex min-h-10 items-center gap-2.5 rounded-md px-2.5 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent motion-reduce:transition-none pointer-coarse:min-h-11 ${on ? "bg-paper text-ink shadow-[0_0_0_1px_var(--grid-major)]" : "text-muted hover:text-ink"}`}>
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${on ? "bg-accent" : "bg-grid-major"}`} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// Steps through `values` in order. With `parse`, the readout is also a text box for an exact value
// between the ends; the buttons then move to the next listed value either side of it.
export function ValueStepper<T>({ label, values, value, show, onChange, hint, parse }: { label: string; values: readonly T[]; value: T; show: (v: T) => string; onChange: (v: T) => void; hint?: ReactNode; parse?: (text: string) => T | null }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const num = (v: T) => (typeof v === "number" ? v : values.indexOf(v));
  const at = values.indexOf(value);
  const below = at >= 0 ? values[at - 1] : [...values].reverse().find((v) => num(v) < num(value));
  const above = at >= 0 ? values[at + 1] : values.find((v) => num(v) > num(value));
  const btn = "inline-flex size-11 shrink-0 items-center justify-center text-lg leading-none text-ink transition-colors duration-150 hover:bg-[#f3f5f9] disabled:text-faint disabled:hover:bg-transparent motion-reduce:transition-none";
  const key = (e: KeyboardEvent) => {
    const to = e.key === "ArrowUp" || e.key === "ArrowRight" ? above : e.key === "ArrowDown" || e.key === "ArrowLeft" ? below : e.key === "Home" ? values[0] : e.key === "End" ? values.at(-1) : undefined;
    if (to === undefined) return;
    e.preventDefault();
    onChange(to);
  };
  const commit = () => {
    if (draft === null || !parse) return;
    const v = parse(draft);
    setDraft(null);
    if (v !== null) onChange(v);
  };
  return (
    <div className="grid gap-2">
      <label id={`${id}-label`} htmlFor={id} className="t-label text-ink">{label}</label>
      <div className="flex items-stretch rounded-lg border border-grid-major bg-paper">
        <button type="button" aria-label={`Less: ${label.toLowerCase()}`} disabled={below === undefined} onClick={() => below !== undefined && onChange(below)} className={`${btn} rounded-s-lg border-e border-grid-major`}>−</button>
        {parse ? (
          <input
            id={id}
            inputMode="numeric"
            value={draft ?? show(value)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => (e.key === "Enter" ? commit() : draft === null && key(e))}
            className="num min-w-0 flex-1 bg-transparent text-center text-base font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent sm:text-sm"
          />
        ) : (
          <div
            id={id}
            role="spinbutton"
            aria-labelledby={`${id}-label`}
            tabIndex={0}
            aria-valuenow={at}
            aria-valuemin={0}
            aria-valuemax={values.length - 1}
            aria-valuetext={show(value)}
            onKeyDown={key}
            className="num grid min-w-0 flex-1 place-items-center text-sm font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            {show(value)}
          </div>
        )}
        <button type="button" aria-label={`More: ${label.toLowerCase()}`} disabled={above === undefined} onClick={() => above !== undefined && onChange(above)} className={`${btn} rounded-e-lg border-s border-grid-major`}>+</button>
      </div>
      {hint && <p className="t-caption">{hint}</p>}
    </div>
  );
}

// Which way is better for a tile's number, so a change can be coloured as good or bad.
export type Better = "lower" | "higher" | "neither";

// Remembers the value a tile showed on the previous run, keyed by the tile's label, so the change
// is read against what the learner last saw rather than against the start.
export function usePrevious<T extends object>(values: T | null): T | null {
  const last = useRef<T | null>(null);
  const shown = useRef<T | null>(null);
  if (values && values !== shown.current) {
    last.current = shown.current;
    shown.current = values;
  }
  return last.current;
}

export function Tile({ label, value, hint, now, before, better = "lower", format }: { label: string; value: string; hint: string; now?: number; before?: number; better?: Better; format?: (v: number) => string }) {
  const changed = now !== undefined && before !== undefined && format !== undefined && format(now) !== format(before);
  const good = changed && better !== "neither" && ((better === "lower") === now! < before!);
  const tone = !changed || better === "neither" ? "" : good ? "text-good" : "text-bad";
  return (
    <div className={`rounded-lg border px-3 py-2 transition-colors duration-300 motion-reduce:transition-none ${changed && better !== "neither" ? (good ? "border-good/40 bg-good/5" : "border-bad/40 bg-bad/5") : "border-grid-fine"}`}>
      <dt className="t-caption text-ink">{label}</dt>
      <dd className="m-0">
        <span className={`num block text-lg ${tone || "text-ink"}`}>{value}</span>
        {changed && (
          <span className={`t-caption block ${tone}`}>
            <span aria-hidden>{now! < before! ? "↓" : "↑"}</span> from {format!(before!)}
          </span>
        )}
        <span className="t-caption block">{hint}</span>
      </dd>
    </div>
  );
}
