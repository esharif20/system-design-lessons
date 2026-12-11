"use client";
// The Runs tab: this session's last runs of one problem, kept in sessionStorage so a reload keeps
// them and a new visit starts clean. Each run is compared with the one before it.
import { useMemo, useSyncExternalStore } from "react";
import { ms } from "@/src/scenario/runs";

export type RunRecord = {
  n: number; // 1 for the session's first run
  at: string; // ISO time
  passed: boolean;
  met: number; // requirements met
  total: number;
  p99Ms?: number; // the worst operation's, on the main test case
  bottleneck?: string; // the busiest part's label
  title?: string; // the approach it matched
};

export const RUNS_KEPT = 8;
export const runsKey = (problemId: string) => `sdm:practice-runs:${problemId}`;

type Store = Pick<Storage, "getItem" | "setItem">;

export function loadRuns(store: Store | null, problemId: string): RunRecord[] {
  try {
    const v = JSON.parse(store?.getItem(runsKey(problemId)) ?? "[]");
    return Array.isArray(v) ? v.filter((r) => r && typeof r.n === "number" && typeof r.passed === "boolean") : [];
  } catch {
    return [];
  }
}

// Newest last; the oldest drop off past RUNS_KEPT.
export function addRun(store: Store | null, problemId: string, run: Omit<RunRecord, "n" | "at">, now = new Date()): RunRecord[] {
  const prev = loadRuns(store, problemId);
  const next = [...prev, { ...run, n: (prev.at(-1)?.n ?? 0) + 1, at: now.toISOString() }].slice(-RUNS_KEPT);
  try {
    store?.setItem(runsKey(problemId), JSON.stringify(next));
  } catch {
    // A full or blocked store only loses the history.
  }
  for (const l of listeners) l();
  return next;
}

// What changed since the run before: "p99 1.2 s → 84 ms · 1 more met · now passes". Null for the first.
export function changeSince(prev: RunRecord | undefined, cur: RunRecord): string | null {
  if (!prev) return null;
  const parts: string[] = [];
  if (prev.p99Ms !== undefined && cur.p99Ms !== undefined && ms(prev.p99Ms) !== ms(cur.p99Ms)) parts.push(`p99 ${ms(prev.p99Ms)} → ${ms(cur.p99Ms)}`);
  const d = cur.met - prev.met;
  if (d) parts.push(`${Math.abs(d)} ${d > 0 ? "more" : "fewer"} met`);
  if (prev.bottleneck && cur.bottleneck && prev.bottleneck !== cur.bottleneck) parts.push(`busiest now ${cur.bottleneck}`);
  if (prev.passed !== cur.passed) parts.push(cur.passed ? "now passes" : "no longer passes");
  return parts.length ? parts.join(" · ") : "No change in the numbers";
}

export function sessionStore(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

// The Runs tab reads the store through React, so a run added anywhere shows at once, and the server
// (which has no session) renders an empty list without a hydration mismatch.
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export function useSessionRuns(problemId: string): RunRecord[] {
  const raw = useSyncExternalStore(subscribe, () => sessionStore()?.getItem(runsKey(problemId)) ?? "[]", () => "[]");
  return useMemo(() => loadRuns({ getItem: () => raw, setItem: () => {} }, problemId), [raw, problemId]);
}
