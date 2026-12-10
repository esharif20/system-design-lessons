// Which side panels of the board a person has folded away, kept in their browser.
export type Panels = { palette: boolean; inspector: boolean }; // true: collapsed
export const PANELS_KEY = "sdm:board-panels";
const OPEN: Panels = { palette: false, inspector: false };

export function loadPanels(storage: Pick<Storage, "getItem">): Panels {
  try {
    const v = JSON.parse(storage.getItem(PANELS_KEY) ?? "null") as Partial<Panels> | null;
    return { palette: v?.palette === true, inspector: v?.inspector === true };
  } catch {
    return OPEN;
  }
}

export function savePanels(storage: Pick<Storage, "setItem">, p: Panels): void {
  try {
    storage.setItem(PANELS_KEY, JSON.stringify(p));
  } catch {
    // A full or blocked store only loses the preference.
  }
}
