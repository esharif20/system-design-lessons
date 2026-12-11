// Candidates, never silent (GH-94 stage 3). A suggestion is used only once the learner accepts it
// (accept() writes it into customData.sdm); a rejected one stays rejected for that board; in an
// interview, suggestions wait until the learner runs, so the board reader never coaches mid-answer.
import { cyrb53 } from "@/src/contracts";
import type { Suggestion } from "./suggest";

// The same suggestion on the same element always has the same key, so a rejection outlives a redraw.
export function keyOf(s: Suggestion): string {
  const on = "elementId" in s && s.kind !== "bind" ? s.elementId : (s as { arrowId: string }).arrowId;
  const what = s.kind === "node" ? `${s.type}/${s.profile}` : s.kind === "bind" ? `${s.end}>${s.elementId}` : s.kind === "edge" ? JSON.stringify(s.patch) : s.kind === "params" ? JSON.stringify(s.params) : s.kind === "line" ? `${s.from}>${s.to}` : "";
  return `${s.kind}:${on}:${cyrb53(what)}`;
}

export type Mode = { interview?: boolean; ran?: boolean };

// What to show now: not rejected, and in an interview only after a run.
export function shown(suggestions: readonly Suggestion[], rejected: ReadonlySet<string>, mode: Mode = {}): Suggestion[] {
  if (mode.interview && !mode.ran) return [];
  return suggestions.filter((s) => !rejected.has(keyOf(s)));
}

// Rejections per board, in local storage like the cache lab's measured marks.
type Store = Pick<Storage, "getItem" | "setItem">;
const storeKey = (board: string) => `board:rejected:${board}`;

export function readRejected(store: Store, board: string): Set<string> {
  try {
    const v = JSON.parse(store.getItem(storeKey(board)) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

export function reject(store: Store, board: string, s: Suggestion): Set<string> {
  const next = readRejected(store, board);
  next.add(keyOf(s));
  store.setItem(storeKey(board), JSON.stringify([...next]));
  return next;
}
