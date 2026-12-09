"use client";

// Progress until accounts store it: stars per finished scenario, kept in localStorage.
// Shape: { "<scenario id>": { stars: 0..3 } }. Other lanes write it when a scenario is graded.
import { useSyncExternalStore } from "react";

export const PROGRESS_KEY = "sdl.progress.v1";
export type Progress = Record<string, { stars: number }>;

export function parseProgress(raw: string | null): Progress {
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Progress = {};
    for (const [k, e] of Object.entries(v as Record<string, unknown>)) {
      const s = (e as { stars?: unknown } | null)?.stars;
      if (typeof s === "number" && Number.isFinite(s) && s >= 0) out[k] = { stars: Math.min(3, Math.floor(s)) };
    }
    return out;
  } catch {
    return {};
  }
}

export function summarise(p: Progress, bookId: string) {
  const mine = Object.entries(p).filter(([id]) => id.startsWith(`${bookId}.`));
  return { done: mine.length, stars: mine.reduce((t, [, e]) => t + e.stars, 0) };
}

const subs = new Set<() => void>();
const read = () => (typeof localStorage === "undefined" ? null : localStorage.getItem(PROGRESS_KEY));
const subscribe = (cb: () => void) => {
  subs.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    subs.delete(cb);
    window.removeEventListener("storage", cb);
  };
};

// The raw string is the snapshot (stable between reads); parsing happens per render.
export function useProgress(bookId: string) {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return summarise(parseProgress(raw), bookId);
}

// Stars earned on one scenario: null until it has been finished.
export function useScenarioStars(scenarioId: string): number | null {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return parseProgress(raw)[scenarioId]?.stars ?? null;
}
