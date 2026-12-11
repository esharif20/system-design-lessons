"use client";
// A styled single choice for lists too long for a segmented control (test cases, engines, stores),
// in place of the browser's own <select>. Button plus listbox, as the ARIA listbox pattern: arrows
// move, Enter or Space picks, Escape closes, Home and End jump, typing a letter jumps to it.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export type ListOption<T extends string> = { value: T; label: string; hint?: string };

export function Listbox<T extends string>({ label, options, value, onChange, placeholder = "Choose", className = "", disabled = false }: {
  label: string; // the accessible name
  options: readonly ListOption<T>[];
  value: T | "" | undefined;
  onChange: (v: T) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const chosen = options.find((o) => o.value === value);
  // Placed against the viewport, so a scrolling parent (a results drawer) never clips it; it opens
  // upwards when there is no room below.
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number }>({ left: 0, width: 0 });

  // Clicking anywhere else closes it.
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    // A fixed list would drift from its button on scroll or resize, so it closes instead.
    const close = (e: Event) => { if (!list.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", off);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    list.current?.querySelector<HTMLElement>(`[data-i="${at}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, at]);

  const show = () => {
    const r = button.current?.getBoundingClientRect();
    if (r) {
      const below = window.innerHeight - r.bottom;
      setPlace(below < 300 && r.top > below ? { left: r.left, width: r.width, bottom: window.innerHeight - r.top + 4 } : { left: r.left, width: r.width, top: r.bottom + 4 });
    }
    setAt(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (i: number) => {
    onChange(options[i].value);
    setOpen(false);
    button.current?.focus();
  };

  function onListKey(e: KeyboardEvent) {
    const last = options.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => setAt((i) => Math.min(last, i + 1)),
      ArrowUp: () => setAt((i) => Math.max(0, i - 1)),
      Home: () => setAt(0),
      End: () => setAt(last),
      Enter: () => pick(at),
      " ": () => pick(at),
      Escape: () => { setOpen(false); button.current?.focus(); },
      Tab: () => setOpen(false),
    };
    if (keys[e.key]) {
      if (e.key !== "Tab") e.preventDefault();
      keys[e.key]();
      return;
    }
    if (e.key.length === 1) {
      const i = options.findIndex((o, j) => j > at && o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      const j = i >= 0 ? i : options.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (j >= 0) setAt(j);
    }
  }

  return (
    <div ref={box} className={`relative min-w-0 ${className}`}>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${chosen?.label ?? placeholder}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(); } }}
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-grid-major bg-paper px-3 text-start text-sm text-ink transition-colors duration-150 hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-50 sm:min-h-10 sm:pointer-coarse:min-h-11"
      >
        <span className={`truncate ${chosen ? "" : "text-muted"}`}>{chosen?.label ?? placeholder}</span>
        <svg aria-hidden viewBox="0 0 16 16" className={`size-4 shrink-0 text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m4 6 4 4 4-4" /></svg>
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-o${at}`}
          onKeyDown={onListKey}
          style={{ left: place.left, width: Math.max(place.width, 224), top: place.top, bottom: place.bottom }}
          className="fixed z-[60] max-h-72 overflow-y-auto overscroll-contain rounded-lg border border-grid-major bg-paper p-1 shadow-[0_12px_32px_-12px_rgb(20_24_31/0.28)] outline-none"
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-o${i}`}
              data-i={i}
              role="option"
              aria-selected={o.value === value}
              onPointerEnter={() => setAt(i)}
              onClick={() => pick(i)}
              className={`grid cursor-pointer gap-0.5 rounded-md px-2.5 py-2 text-sm ${i === at ? "bg-[#eef3fc]" : ""} ${o.value === value ? "font-semibold text-accent" : "text-ink"}`}
            >
              <span>{o.label}</span>
              {o.hint && <span className="t-caption font-normal">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
