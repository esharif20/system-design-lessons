// The components the board's overlay draws on (dots, notes, pins, utilisation). Keyed by element id:
// a copy made with Cmd+D carries its source's sdm.id until reidCopies gives it its own on the next
// change, and for that one render two boxes share an sdm id. React keys must not.
import { groupBox, sdmOf, type BoardElement, type Box } from "./board";

export type OverlayBox = { key: string; sdmId: string; x: number; y: number; w: number; h: number; group: Box };

export function overlayBoxes(els: readonly BoardElement[]): OverlayBox[] {
  return els
    .filter((e) => !e.isDeleted && e.type !== "arrow" && sdmOf(e).type)
    .map((e) => ({ key: e.id, sdmId: String(sdmOf(e).id), x: e.x ?? 0, y: e.y ?? 0, w: e.width ?? 0, h: e.height ?? 0, group: groupBox(els, e) }));
}

// One box per sdm id for things that act on the component (its Notes button): the first drawn.
export const firstPerComponent = (boxes: readonly OverlayBox[]) => boxes.filter((b, i) => boxes.findIndex((x) => x.sdmId === b.sdmId) === i);
