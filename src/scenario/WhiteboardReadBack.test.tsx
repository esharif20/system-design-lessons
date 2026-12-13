// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import type { CanvasElement } from "@/src/whiteboard/types";
import { place } from "./placement";
import { geoOf, readBackItems, ReadBackLayer, useBoardReadBack } from "./WhiteboardReadBack";

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const els = [
  { id: "c", type: "rectangle", x: 0, y: 0, width: 80, height: 60, customData: { sdm: { id: "c", type: "client", profile: "browser", params: {} } } },
  { id: "app", type: "rectangle", x: 200, y: 0, width: 80, height: 60, customData: { sdm: { id: "app", type: "app_server", profile: "generic", params: {} } } },
  { id: "r", type: "rectangle", x: 400, y: 0, width: 80, height: 60 },
  { id: "r_t", type: "text", containerId: "r", text: "Redis" },
  { id: "a1", type: "arrow", x: 80, y: 30, points: [[0, 0], [120, 0]], startBinding: { elementId: "c" }, endBinding: { elementId: "app" }, customData: { sdm: { id: "a1" } } },
  { id: "a2", type: "arrow", x: 280, y: 30, points: [[0, 0], [120, 0]], startBinding: { elementId: "app" }, endBinding: { elementId: "r" }, customData: { sdm: { id: "a2" } } },
] as unknown as CanvasElement[];
const graph = canvasToGraph(els).graph;
const ops = [{ name: "get", kind: "read" as const }];
const view = { scrollX: 0, scrollY: 0, zoom: 1 };

it("shows chips, hatches what the run leaves out, and a card that applies the suggestion through patch", () => {
  const patched: CanvasElement[] = [];
  const { result } = renderHook(() => useBoardReadBack({ elements: els, graph, ops, board: "b", labelOf: (id) => id, patch: (id, fn) => patched.push(fn(els.find((e) => e.id === id)!)) }));
  const geo = geoOf(els as never);
  const spots = place(readBackItems(result.current.props.marks, geo, new Map(), 1), { boxes: geo.filter((g) => !g.path).map((g) => ({ key: g.id, ...g })), lines: geo.flatMap((g) => g.lines ?? []) });
  render(<ReadBackLayer readBack={result.current.props} geo={geo} view={view} spots={spots} />);
  expect(document.querySelector('[data-chip="app"]')!.textContent).toBe("App server");
  expect(document.querySelector('[data-ignored="r"]')).toBeTruthy();
  expect(screen.getByText(/How each request travels/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Use it" }));
  expect(patched).toHaveLength(1);
  expect((patched[0].customData!.sdm as { type: string }).type).toBe("cache");
});

it("remembers No for this board", () => {
  const { result, rerender } = renderHook(() => useBoardReadBack({ elements: els, graph, ops, board: "b", labelOf: (id) => id, patch: () => {} }));
  expect(result.current.props.cards).toHaveLength(1);
  act(() => result.current.props.cards[0].onReject());
  rerender();
  expect(result.current.props.cards).toHaveLength(0);
  const again = renderHook(() => useBoardReadBack({ elements: els, graph, ops, board: "b", labelOf: (id) => id, patch: () => {} }));
  expect(again.result.current.props.cards).toHaveLength(0);
});

it("keeps each board's No to that board when the board changes", () => {
  const { result, rerender } = renderHook(({ board }) => useBoardReadBack({ elements: els, graph, ops, board, labelOf: (id) => id, patch: () => {} }), { initialProps: { board: "one" } });
  act(() => result.current.props.cards[0].onReject());
  rerender({ board: "two" });
  expect(result.current.props.cards).toHaveLength(1);
  rerender({ board: "one" });
  expect(result.current.props.cards).toHaveLength(0);
});

it("holds suggestions in an interview until the learner runs", () => {
  const held = renderHook(({ ran }) => useBoardReadBack({ elements: els, graph, ops, board: "i", labelOf: (id) => id, patch: () => {}, interview: true, ran }), { initialProps: { ran: false } });
  expect(held.result.current.props.cards).toHaveLength(0);
  expect(held.result.current.props.held).toBe("1 suggestion about your drawing will show after you run.");
  held.rerender({ ran: true });
  expect(held.result.current.props.cards).toHaveLength(1);
});
