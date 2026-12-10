// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { refitOnFonts } from "./boardFonts";

// The real one needs a canvas: here a text is as wide as the font now draws it.
vi.mock("@excalidraw/excalidraw", () => ({
  restoreElements: (els: { type: string; width: number }[]) => els.map((e) => (e.type === "text" ? { ...e, width: 118 } : { ...e, width: 999 })),
}));
afterEach(() => vi.unstubAllGlobals());

const text = { id: "t", type: "text", x: 0, y: 0, width: 92, height: 20, text: "Shop database" };
const box = { id: "b", type: "rectangle", x: 0, y: 0, width: 150, height: 104 };

describe("refitting board text", () => {
  const setup = () => {
    let els: unknown[] = [box, text];
    const updateScene = vi.fn((s: { elements: unknown[] }) => { els = s.elements; });
    const fonts = Object.assign(new EventTarget(), { ready: Promise.resolve() });
    Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
    return { api: { getSceneElementsIncludingDeleted: () => els, updateScene: updateScene as never }, updateScene, fonts };
  };

  it("takes the new size for text and leaves shapes alone, once", async () => {
    const { api, updateScene, fonts } = setup();
    const stop = refitOnFonts(api);
    await Promise.resolve();
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(updateScene).toHaveBeenCalledTimes(1);
    expect(updateScene.mock.calls[0][0].elements).toEqual([box, { ...text, width: 118 }]);
    stop();
  });

  it("does nothing after it is stopped", async () => {
    const { api, updateScene, fonts } = setup();
    refitOnFonts(api)();
    await Promise.resolve();
    fonts.dispatchEvent(new Event("loadingdone"));
    expect(updateScene).not.toHaveBeenCalled();
  });
});
