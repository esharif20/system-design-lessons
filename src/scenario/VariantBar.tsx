"use client";
// GH-89: which variant this is, and a way to a different one. Only the number shows: the knob values
// are facts the learner is meant to ask for.
import { nextSeed } from "./variants/core";
import type { VariantInfo } from "./variants";

export function VariantBar({ variant, className = "" }: { variant?: VariantInfo; className?: string }) {
  if (!variant) return null;
  // A new seed is a new interview: different numbers, an empty board and a new session. A full load
  // drops every bit of this attempt's state, the clock included.
  // Other parameters (a slice's level and mode, GH-93) stay as they are.
  const another = () => {
    const q = new URLSearchParams(window.location.search);
    q.set("v", String(nextSeed(variant.count, variant.seed)));
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load is the point
    window.location.assign(`${window.location.pathname}?${q}`);
  };
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
      <span className="t-caption rounded-full border border-grid-major px-2.5 py-0.5">
        Variant <span className="num text-ink">{variant.seed}</span> of <span className="num">{variant.count}</span>
      </span>
      <button type="button" onClick={another} className="min-h-9 rounded-lg border border-grid-major bg-paper px-3 text-sm font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        Try another variant
      </button>
    </div>
  );
}
