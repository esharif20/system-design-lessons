// The guided board: the boxes as they are placed before the learner connects them, and the edits the
// tour makes for them ("Show me", "Break it"). Pure, so the reader can be tested on the result.
import type { DesignGraph } from "@/src/contracts";
import { createComponentGroup, mainId, type Skeleton } from "@/src/whiteboard/kit";
import { isOutline, snapArrows, type El } from "@/src/whiteboard/outline";
import { CACHE_ASIDE_OFF, patchSdm, sdmOf } from "@/src/scenario/board";
import { arrowsOf, LINKS, NAME, strays, type Link, type PartId } from "./stages";

// Wide: the path runs left to right, clicks along the top and new links along the bottom, with the links
// database between them. Narrow: three columns, so the boxes stay big enough to press on a phone. No
// arrow of the finished design crosses a box or another arrow in either.
const AT: Record<"wide" | "narrow", Record<PartId, [number, number]>> = {
  wide: { client: [0, 265], lb: [262, 255], app: [546, 170], cache: [836, 0], queue: [836, 176], db: [852, 336], gateway: [546, 508], writer: [836, 512], codes: [1126, 508], counter: [1122, 180], clicks: [1139, 0] },
  narrow: { client: [4, 8], lb: [236, 0], gateway: [480, 4], cache: [0, 176], app: [240, 180], writer: [480, 180], queue: [0, 366], db: [253, 356], codes: [480, 356], counter: [0, 546], clicks: [253, 532] },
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

// What an arrow carries, as the board stores it. Nothing: it carries every request.
const carries = (l: Pick<Link, "ops" | "async" | "always">) => l.ops && { ops: [...l.ops], ...(l.async && { async: true }), ...(l.always && { order: 1, [CACHE_ASIDE_OFF]: true }) };

// Arrows the learner drew, marked with the requests they carry.
export function carry<T extends El>(elements: readonly T[]): readonly T[] {
  const marks = new Map(arrowsOf(elements as never).flatMap((a) => {
    const link = LINKS.find((l) => l.from === a.from && l.to === a.to);
    return link && carries(link) ? [[a.id, carries(link)!] as const] : [];
  }));
  if (!elements.some((e) => marks.has(e.id) && !sdmOf(e as never).ops)) return elements;
  return elements.map((e) => (marks.has(e.id) && !sdmOf(e as never).ops ? (patchSdm(e as never, marks.get(e.id)!) as T) : e));
}

// The arrow the learner would have drawn. Centre to centre, then landed on the two outlines.
// `again`: a second copy too, so that one drawn twice is told so.
export function connect<T extends El>(elements: readonly T[], link: Pick<Link, "ops" | "async" | "always"> & { from: string; to: string }, again = false): readonly T[] {
  if (!again && arrowsOf(elements as never).some((a) => a.from === link.from && a.to === link.to)) return elements; // already drawn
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
    ...(carries(link) && { customData: { sdm: carries(link) } }),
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
