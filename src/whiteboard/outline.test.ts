// @vitest-environment jsdom
import "./testEnv";
import { convertToExcalidrawElements, restoreElements } from "@excalidraw/excalidraw";
import { describe, expect, it } from "vitest";
import { COMPONENT_TYPES } from "@/src/contracts/components";
import { createComponentGroup, mainId } from "./kit";
import { boxOf, GAP, isOutline, orderOutlines, snapArrows, upgradeBoard, type El } from "./outline";
import { canvasToGraph } from "./toGraph";

const toCanvas = (sk: unknown[]) => convertToExcalidrawElements(sk as never, { regenerateIds: false }) as unknown as El[];
const groupParts = (els: readonly El[], id: string) => els.filter((e) => e.groupIds?.[0] === `grp_${id}` && e.type !== "text" && !isOutline(e));
const tip = (a: El) => [a.x! + a.points!.at(-1)![0], a.y! + a.points!.at(-1)![1]];
// An arrow from a client to the component, ending on its body as Excalidraw 0.18 left it before GH-71.
const oldBoard = (type: (typeof COMPONENT_TYPES)[number]) => {
  const els = toCanvas([
    ...createComponentGroup("client", 0, 0, "a"),
    ...createComponentGroup(type, 500, 0, "b"),
    { type: "arrow", id: "ar", x: 200, y: 50, width: 360, height: 0, start: { id: mainId("a") }, end: { id: mainId("b") } },
  ]);
  return els.filter((e) => !isOutline(e));
};

describe("component outlines (GH-71)", () => {
  it.each(COMPONENT_TYPES)("%s: the outline covers every mark of the component", (type) => {
    const els = toCanvas(createComponentGroup(type, 40, 30, "n"));
    const ring = boxOf([els.find(isOutline)!]);
    const marks = boxOf(groupParts(els, "n"));
    for (const k of ["x", "y", "w", "h"] as const) expect(ring[k]).toBeCloseTo(marks[k], 5);
  });

  it.each(COMPONENT_TYPES)("%s: an old board's arrow moves to the outline and still reads as the same edge", (type) => {
    const els = upgradeBoard(oldBoard(type));
    const arrow = els.find((e) => e.type === "arrow")!;
    const ring = els.find((e) => isOutline(e) && e.groupIds?.[0] === "grp_b")!;
    expect(arrow.endBinding!.elementId).toBe(ring.id);
    const [x, y] = tip(arrow);
    const box = boxOf([ring]);
    // On the outline, one gap out: never inside the drawing.
    const outside = Math.max(box.x - x, x - (box.x + box.w), box.y - y, y - (box.y + box.h));
    expect(outside).toBeCloseTo(GAP, 5);
    expect(ring.boundElements).toContainEqual({ id: arrow.id, type: "arrow" });
    expect(els.find((e) => e.id === mainId("b"))!.boundElements?.some((b) => b.type === "arrow")).toBeFalsy();
    const { graph, warnings } = canvasToGraph(els as never);
    expect(warnings).toEqual([]);
    expect(graph.edges.map((e) => [e.from, e.to])).toEqual([["a", "b"]]);
  });

  it("pulls back a head released inside the outline, and its tail with it", () => {
    const els = toCanvas([...createComponentGroup("client", 0, 0, "a"), ...createComponentGroup("cdn", 500, 0, "b")]);
    const ring = (id: string) => els.find((e) => isOutline(e) && e.groupIds?.[0] === `grp_${id}`)!;
    // From the middle of the laptop to the globe, as drawn by hand.
    const arrow = { id: "ar", type: "arrow", x: 84, y: 40, width: 426, height: 0, points: [[0, 0], [426, 0]], startBinding: { elementId: ring("a").id }, endBinding: { elementId: ring("b").id } } as El;
    const snapped = snapArrows([...els, arrow]);
    const a = snapped.find((e) => e.id === "ar")!;
    expect(a.x).toBeCloseTo(168 + GAP, 5);
    expect(tip(a)[0]).toBeCloseTo(500 - GAP, 5);
    expect(a.width).toBeCloseTo(500 - 168 - 2 * GAP, 5);
    expect(snapArrows(snapped)).toBe(snapped);
  });

  // The gaps are between the outlines; components drawn this close leave no room for the usual gap.
  it.each([[0, 0], [10, 0], [20, 12], [0, 40], [-8, 0]])("ends the head at the target's edge when the boxes are %d apart and %d lower", (apart, lower) => {
    const a = toCanvas(createComponentGroup("app_server", 0, 0, "a"));
    const A = boxOf([a.find(isOutline)!]);
    const probe = boxOf([toCanvas(createComponentGroup("cache", 0, 0, "b")).find(isOutline)!]);
    const els = [...a, ...toCanvas(createComponentGroup("cache", A.x + A.w + apart - probe.x, lower, "b"))];
    const ring = (id: string) => els.find((e) => isOutline(e) && e.groupIds?.[0] === `grp_${id}`)!;
    const B = boxOf([ring("b")]);
    const from = [A.x + A.w + 6, A.y + A.h / 2], to = [B.x + B.w / 2, B.y + B.h / 2];
    const arrow = { id: "ar", type: "arrow", x: from[0], y: from[1], width: 1, height: 1, points: [[0, 0], [to[0] - from[0], to[1] - from[1]]], startBinding: { elementId: ring("a").id }, endBinding: { elementId: ring("b").id } } as El;
    const snapped = snapArrows([...els, arrow]);
    const done = snapped.find((e) => e.id === "ar")!;
    const [x, y] = tip(done);
    expect(Math.max(B.x - x, x - (B.x + B.w), B.y - y, y - (B.y + B.h))).toBeCloseTo(0, 5); // on the edge
    expect(Math.hypot(...(done.points!.at(-1) as [number, number]))).toBeGreaterThanOrEqual(20); // long enough to read
    expect(snapArrows(snapped)).toBe(snapped);
    expect(canvasToGraph(snapped as never).graph.edges.map((e) => [e.from, e.to])).toEqual([["a", "b"]]);
  });

  it("upgrades once: an upgraded board, saved and restored, is left alone", () => {
    const els = upgradeBoard(oldBoard("cdn"));
    expect(upgradeBoard(els)).toBe(els);
    expect(snapArrows(els)).toBe(els);
    const back = restoreElements(JSON.parse(JSON.stringify(els)), null) as unknown as El[];
    expect(upgradeBoard(back)).toBe(back);
  });

  it("rests under its component and is raised above everything for drawing", () => {
    const resting = toCanvas([...createComponentGroup("cdn", 0, 0, "a"), ...createComponentGroup("cache", 300, 0, "b")]);
    expect(orderOutlines(resting, false)).toBe(resting);
    const raised = orderOutlines(resting, true);
    expect(raised.slice(-2).every(isOutline)).toBe(true);
    expect(orderOutlines(raised, true)).toBe(raised);
    expect(orderOutlines(raised, false).map((e) => e.id)).toEqual(resting.map((e) => e.id));
  });
});
