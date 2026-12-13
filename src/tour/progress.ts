// Where the learner is in the guided run, kept in the browser so a reload resumes the step. The board
// itself is saved by the board screen; the numbers come from running it again (the seed is fixed).
import { IN_REPLAY, STAGES, type Facts, type Stage } from "./stages";

export const GUIDE_KEY = "sdm.guided.v2";
export type Progress = { stage: Stage; base?: Facts }; // base: the run before "Break it", to compare with
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readProgress(store: Store): Progress | null {
  try {
    const p = JSON.parse(store.getItem(GUIDE_KEY) ?? "null") as Progress | null;
    if (!p || !STAGES.includes(p.stage)) return null;
    // The call screen opens from a run that holds, so a reload goes back one stage and runs again. The
    // replay's dialog is closed by one, so it is offered again.
    const stage = p.stage === "call" ? "mend" : IN_REPLAY.has(p.stage) ? "real" : p.stage;
    return { stage, ...(typeof p.base?.p99Ms === "number" ? { base: p.base } : {}) };
  } catch {
    return null;
  }
}

export function saveProgress(store: Store, p: Progress): void {
  try {
    store.setItem(GUIDE_KEY, JSON.stringify(p));
  } catch {
    // Storage full or blocked: the tour still works for this visit.
  }
}

export function clearProgress(store: Store): void {
  try {
    store.removeItem(GUIDE_KEY);
  } catch {
    // As above.
  }
}
