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

// GH-117: the board keeps at least this much width, however many panels are open beside it. Short of
// room, the component bar goes back to its rail first, then a panel opens over whatever is to the left of
// the board (build mode's doc), or over the board's edge where nothing is.
export const BOARD_MIN = 600;
const REM = { handles: 3, bar: 15.5, rail: 3.4375, labelledRail: 4.75, details: 21.25, detailsMin: 18 };
export type PanelFit = {
  palette: "rail" | "beside" | "left" | "over";
  inspector: "hidden" | "beside" | "left" | "over";
  detailsPx: number; // how wide the details panel is
  bothFit: boolean; // room for the full bar and the details panel together
};
// `width`: what the bar, the board and the details panel share; null before it has been measured.
// `left`: the room on the page to the left of that.
export function fitPanels(width: number | null, open: Panels, labelled: boolean, rem = 16, left = 0): PanelFit {
  const free = (width ?? Infinity) - REM.handles * rem - BOARD_MIN;
  const full = REM.details * rem;
  const rail = (labelled ? REM.labelledRail : REM.rail) * rem;
  const bothFit = free >= REM.bar * rem + full;
  if (open.inspector) return { palette: open.palette ? "rail" : free >= REM.bar * rem ? "beside" : left >= REM.bar * rem ? "left" : "over", inspector: "hidden", detailsPx: full, bothFit };
  if (bothFit && !open.palette) return { palette: "beside", inspector: "beside", detailsPx: full, bothFit };
  const room = Math.floor(free - rail);
  if (room < REM.detailsMin * rem && left >= REM.detailsMin * rem) return { palette: "rail", inspector: "left", detailsPx: left <= 26 * rem ? left : full, bothFit }; // the whole of a narrow column, not a sliver less
  return room >= REM.detailsMin * rem ? { palette: "rail", inspector: "beside", detailsPx: Math.min(full, room), bothFit } : { palette: "rail", inspector: "over", detailsPx: full, bothFit };
}
