import { describe, expect, it } from "vitest";
import { BOARD_MIN, fitPanels } from "./panels";

const open = { palette: false, inspector: false };
// What the board is left with: anything "left" or "over" takes no width from it.
const board = (width: number, f: ReturnType<typeof fitPanels>, labelled: boolean) =>
  width - 48 - (f.palette === "beside" ? 248 : labelled ? 76 : 55) - (f.inspector === "beside" ? f.detailsPx : 0);

describe("side panels and the board's least width (GH-117)", () => {
  it.each([1024, 1100, 1200, 1280, 1440, 1920])("keeps 600px for an interview board at %i, whatever is open", (w) => {
    for (const palette of [true, false]) for (const inspector of [true, false]) expect(board(w, fitPanels(w, { palette, inspector }, false), false)).toBeGreaterThanOrEqual(BOARD_MIN);
  });
  it.each([1024, 1100, 1200, 1279])("keeps it beside build mode's doc at %i, and covers the doc instead of the board", (w) => {
    const doc = Math.min(384, Math.max(300, w - 728));
    for (const [palette, inspector] of [[true, false], [false, true], [false, false]]) {
      const f = fitPanels(w - doc, { palette, inspector }, true, 16, doc);
      expect(board(w - doc, f, true)).toBeGreaterThanOrEqual(BOARD_MIN);
      expect([f.palette, f.inspector]).not.toContain("over");
    }
  });
  it("gives up the full component bar before the details panel, and neither on a wide screen", () => {
    expect(fitPanels(1100, open, false)).toMatchObject({ palette: "rail", inspector: "beside", detailsPx: 340 });
    expect(fitPanels(1440, open, false)).toMatchObject({ palette: "beside", inspector: "beside", bothFit: true });
    expect(fitPanels(null, open, false)).toMatchObject({ palette: "beside", inspector: "beside" }); // not measured yet
  });
  it("opens over the board only where nothing is to its left", () => {
    expect(fitPanels(700, open, false).inspector).toBe("over");
  });
});
