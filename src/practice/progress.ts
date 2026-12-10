// What the learner has solved, kept in this browser until M9 adds the mastery table.
export const PROGRESS_KEY = "sdm:practice";

export type Progress = { solved: string[]; seen: Record<string, string[]> };
export const EMPTY_PROGRESS: Progress = { solved: [], seen: {} };

type Store = Pick<Storage, "getItem" | "setItem">;

export function parseProgress(raw: string | null): Progress {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Progress> | null;
    return {
      solved: Array.isArray(v?.solved) ? v.solved.filter((x) => typeof x === "string") : [],
      seen: v?.seen && typeof v.seen === "object" ? v.seen : {},
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

export function record(p: Progress, problemId: string, approachId: string | null, passed: boolean): Progress {
  const seen = p.seen[problemId] ?? [];
  return {
    solved: passed && !p.solved.includes(problemId) ? [...p.solved, problemId] : p.solved,
    seen: approachId && !seen.includes(approachId) ? { ...p.seen, [problemId]: [...seen, approachId] } : p.seen,
  };
}

const listeners = new Set<() => void>();
export function subscribe(l: () => void) {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", l);
  };
}
// The raw string, so useSyncExternalStore sees a stable value between changes.
export const readRaw = () => {
  try {
    return window.localStorage.getItem(PROGRESS_KEY);
  } catch {
    return null;
  }
};
export function saveResult(problemId: string, approachId: string | null, passed: boolean, store: Store = window.localStorage) {
  try {
    store.setItem(PROGRESS_KEY, JSON.stringify(record(parseProgress(store.getItem(PROGRESS_KEY)), problemId, approachId, passed)));
  } catch {
    // A full or blocked store only loses the progress mark.
  }
  listeners.forEach((l) => l());
}
