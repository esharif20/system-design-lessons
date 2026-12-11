// Whether the visitor has seen or dismissed the tour. Browser storage only, and tolerant of it being
// unavailable (private windows, blocked storage): the tour then simply offers itself each visit.
export const TOUR_KEY = "sdm.tour.v1";

export function tourDismissed(store: Pick<Storage, "getItem"> | null | undefined = safe()): boolean {
  try {
    return store?.getItem(TOUR_KEY) === "done";
  } catch {
    return false;
  }
}

export function dismissTour(store: Pick<Storage, "setItem"> | null | undefined = safe()): void {
  try {
    store?.setItem(TOUR_KEY, "done");
  } catch {
    /* storage full or blocked: nothing to remember it in */
  }
}

function safe(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
