// The browser's copy of progress. Signed out it is the only copy; signed in it holds what has not
// been sent yet. Pure apart from the Storage passed in.
import { applyAttempts } from "./mastery";
import type { AttemptInput, MasteryMap } from "./types";

export const STORE_KEY = "sdm:progress";
const KEEP = 200; // enough to rebuild mastery and to upload on first sign-in

export type Local = {
  anon: AttemptInput[]; // made signed out; offered for upload on sign-in
  pending: AttemptInput[]; // made signed in, not yet sent
  failed: Record<string, boolean>; // by item id: did the last attempt fail
};
export const EMPTY: Local = { anon: [], pending: [], failed: {} };

type Store = Pick<Storage, "getItem" | "setItem">;

export function read(store: Store): Local {
  try {
    const v = JSON.parse(store.getItem(STORE_KEY) ?? "null") as Partial<Local> | null;
    return {
      anon: Array.isArray(v?.anon) ? v.anon : [],
      pending: Array.isArray(v?.pending) ? v.pending : [],
      failed: v?.failed && typeof v.failed === "object" ? v.failed : {},
    };
  } catch {
    return EMPTY;
  }
}

export function write(store: Store, local: Local) {
  try {
    store.setItem(STORE_KEY, JSON.stringify({ ...local, anon: local.anon.slice(-KEEP), pending: local.pending.slice(-KEEP) }));
  } catch {
    // A full or blocked store only loses progress.
  }
}

export function add(local: Local, attempt: AttemptInput, signedIn: boolean): Local {
  const list = signedIn ? "pending" : "anon";
  return { ...local, [list]: [...local[list], attempt], failed: { ...local.failed, [attempt.itemId]: !attempt.passed } };
}

export function drop(local: Local, ids: ReadonlySet<string>): Local {
  return { ...local, anon: local.anon.filter((a) => !ids.has(a.id)), pending: local.pending.filter((a) => !ids.has(a.id)) };
}

// Mastery as it stands: what the server holds (nothing when signed out) plus what it has not seen.
export const mastery = (server: MasteryMap, local: Local, signedIn: boolean): MasteryMap => applyAttempts(server, signedIn ? local.pending : local.anon);
