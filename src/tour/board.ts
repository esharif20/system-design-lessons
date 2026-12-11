// The guided board: the boxes as they are placed before the learner connects them, and the edits the
// tour makes for them ("Show me", "Break it"). Pure, so the reader can be tested on the result.
import type { DesignGraph } from "@/src/contracts";
import { createComponentGroup, mainId, type Skeleton } from "@/src/whiteboard/kit";
import { isOutline, snapArrows, type El } from "@/src/whiteboard/outline";
import { arrowsOf, NAME, strays, type Link, type PartId } from "./stages";

// Wide: the path runs left to right, with the two stores one above the other. Narrow: two columns, so
// the boxes stay readable and big enough to press on a phone.
const AT: Record<"wide" | "narrow", Record<PartId, [number, number]>> = {
  wide: { client: [0, 110], lb: [270, 100], app: [550, 108], cache: [840, 0], db: [852, 216] },
  narrow: { client: [0, 10], lb: [250, 0], app: [254, 180], cache: [0, 176], db: [267, 350] },
};

// Parts and settings come from the reference design; the arrows are the learner's to draw.
export function starter(graph: DesignGraph, wide: boolean): Skeleton[] {
  const at = AT[wide ? "wide" : "narrow"];
  return graph.nodes.flatMap((n) => {
    const id = n.id as PartId;
    if (!at[id]) return [];
    const group = createComponentGroup(n.type, ...at[id], id, NAME[id]);
    const main = group.find((g) => g.id === mainId(id))!;
    main.customData = { sdm: { id, type: n.type, profile: n.profile, params: n.params, label: NAME[id] } };
    return group;
  });
}

const rand = () => Math.floor(Math.random() * 2 ** 31);

// The arrow the learner would have drawn. Centre to centre, then landed on the two outlines.
export function connect<T extends El>(elements: readonly T[], link: Link): readonly T[] {
  if (arrowsOf(elements as never).some((a) => a.from === link.from && a.to === link.to)) return elements; // already drawn
  const ring = (id: string) => elements.find((e) => !e.isDeleted && isOutline(e) && (e.customData?.sdmPart as { of?: string }).of === id);
  const [a, b] = [ring(link.from), ring(link.to)];
  if (!a || !b) return elements;
  const mid = (e: El) => [(e.x ?? 0) + (e.width ?? 0) / 2, (e.y ?? 0) + (e.height ?? 0) / 2] as const;
  const [[x, y], [x1, y1]] = [mid(a), mid(b)];
  const id = `guide_${link.from}_${link.to}_${rand().toString(36)}`;
  const arrow = {
    id, type: "arrow", x, y, width: Math.abs(x1 - x), height: Math.abs(y1 - y), angle: 0,
    points: [[0, 0], [x1 - x, y1 - y]], lastCommittedPoint: null, elbowed: false,
    startBinding: { elementId: a.id, focus: 0, gap: 6 }, endBinding: { elementId: b.id, focus: 0, gap: 6 }, startArrowhead: null, endArrowhead: "arrow",
    strokeColor: "#14181f", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid", roughness: 1, opacity: 100,
    roundness: { type: 2 }, groupIds: [], frameId: null, index: null, boundElements: null, link: null, locked: false, isDeleted: false,
    seed: rand(), version: 1, versionNonce: rand(), updated: Date.now(),
  } as unknown as T;
  const bound = elements.map((e) => (e.id === a.id || e.id === b.id ? { ...e, version: (e.version ?? 0) + 1, versionNonce: rand(), boundElements: [...(e.boundElements ?? []), { id, type: "arrow" }] } : e));
  return snapArrows([...bound, arrow]);
}

export function removeArrows<T extends El>(elements: readonly T[], ids: ReadonlySet<string>): readonly T[] {
  if (!ids.size) return elements;
  return elements.map((e) => (ids.has(e.id) ? { ...e, isDeleted: true, version: (e.version ?? 0) + 1, versionNonce: rand() } : e));
}

// Tries that missed go once the right arrow is in, so nothing extra is in the run.
export const tidy = <T extends El>(elements: readonly T[]): readonly T[] => removeArrows(elements, new Set(strays(elements as never).map((a) => a.id)));

export function disconnect<T extends El>(elements: readonly T[], link: Link): readonly T[] {
  return removeArrows(elements, new Set(arrowsOf(elements as never).filter((a) => a.from === link.from && a.to === link.to).map((a) => a.id)));
}
