"use client";
// The practice pages' one door to progress (GH-63): the ?seed= variant and recording each attempt.
import { useMemo, useRef, useSyncExternalStore } from "react";
import type { Problem } from "@/src/contracts/problem";
import { recordAttempt } from "@/src/progress/client";
import { variantValues } from "@/src/progress/today";

export { variantValues };

// ?seed=N picks a variant of the problem's numbers; Today links to a fresh one at each review.
export function parseSeed(search: string): number {
  const n = Number(new URLSearchParams(search).get("seed"));
  return Number.isInteger(n) && n > 0 && n <= 1_000_000 ? n : 0;
}
const readSeed = () => parseSeed(window.location.search);
const noSubscribe = () => () => {};

// The seed (null on the server, before the URL can be read), its values, and a recorder that times
// each attempt from the last one. `hints` is the highest tutor rung reached (0 to 5), so a pass after
// a big hint is scheduled as a hard one.
export function useAttempt(problem: Pick<Problem, "id" | "pattern" | "secondary" | "params">) {
  const seed = useSyncExternalStore(noSubscribe, readSeed, () => null);
  const values = useMemo(() => variantValues(problem.params, seed ?? 0), [problem.params, seed]);
  const since = useRef<number | null>(null);
  const record = (passed: boolean, hints = 0) => {
    const now = performance.now();
    const ms = Math.max(0, Math.round(now - (since.current ?? 0)));
    since.current = now;
    void recordAttempt({ itemKind: "problem", itemId: problem.id, patternIds: [problem.pattern, ...problem.secondary].slice(0, 4), seed: seed ?? 0, passed, ms, hints: Math.max(0, Math.min(5, Math.round(hints))) });
  };
  return { seed, values, record };
}

// "A new variant, so the brief's numbers change: ..." or null for the problem as written.
export function variantLine(problem: Pick<Problem, "params">, values: Record<string, number>): string | null {
  const keys = Object.keys(values);
  if (!keys.length) return null;
  return `A new variant, so the brief’s numbers change: ${keys.map((k) => `${problem.params[k].label.toLowerCase()} is ${values[k]}${problem.params[k].unit === "x" ? " times" : problem.params[k].unit ? ` ${problem.params[k].unit}` : ""}`).join("; ")}.`;
}
