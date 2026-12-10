// Board text is measured when the elements are made, often before Excalidraw has fetched its
// hand-drawn font; the narrower fallback's width then clips the drawn label (GH-77). Measure again
// once fonts arrive. Saved boards carry the old widths, so this mends them too.
import { restoreElements } from "@excalidraw/excalidraw";

type Text = { id: string; type: string; x: number; y: number; width: number; height: number; text?: string };
export type FontApi = { getSceneElementsIncludingDeleted: () => readonly unknown[]; updateScene: (scene: { elements: never }) => void };

export function refitOnFonts(api: FontApi): () => void {
  const fit = () => {
    const now = api.getSceneElementsIncludingDeleted() as readonly Text[];
    const fresh = new Map((restoreElements(now as never, null, { refreshDimensions: true, repairBindings: true }) as unknown as Text[]).map((e) => [e.id, e]));
    let changed = false;
    // Excalidraw only refreshes sizes while repairing bindings. Only the text boxes are taken: the rest of the scene is left exactly as it was.
    const next = now.map((e) => {
      const f = e.type === "text" ? fresh.get(e.id) : undefined;
      if (!f || (Math.abs(f.width - e.width) < 1 && Math.abs(f.height - e.height) < 1)) return e;
      changed = true;
      return { ...e, x: f.x, y: f.y, width: f.width, height: f.height, text: f.text };
    });
    if (changed) api.updateScene({ elements: next as never });
  };
  const fonts = typeof document === "undefined" ? undefined : document.fonts;
  if (!fonts) return () => {};
  let live = true;
  fonts.addEventListener("loadingdone", fit);
  void fonts.ready.then(() => live && fit());
  return () => {
    live = false;
    fonts.removeEventListener("loadingdone", fit);
  };
}
