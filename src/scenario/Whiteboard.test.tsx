// @vitest-environment jsdom
// The zoom rule (GH-45): nothing that scales the canvas opens a component's notes. Excalidraw is a
// stand-in that hands back onChange, so the test drives the camera and selection itself.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Whiteboard from "./Whiteboard";

let onChange: (els: unknown[], app: unknown) => void;
let initialData: { appState: { currentItemArrowType?: string } };
const updateScene = vi.fn();
let scene: unknown[] = [];
let appState: unknown = {};
const excalidraw = { updateScene, getAppState: () => appState, getSceneElements: () => scene, getSceneElementsIncludingDeleted: () => scene };
vi.mock("@excalidraw/excalidraw/index.css", () => ({}));
vi.mock("@excalidraw/excalidraw", () => ({
  Excalidraw: (props: { onChange: typeof onChange; initialData: typeof initialData; excalidrawAPI: (a: unknown) => void }) => {
    onChange = props.onChange;
    initialData = props.initialData;
    const { excalidrawAPI } = props;
    useEffect(() => excalidrawAPI(excalidraw), [excalidrawAPI]);
    return <div data-testid="canvas" tabIndex={0}><textarea aria-label="label editor" /></div>;
  },
  convertToExcalidrawElements: (x: unknown) => x,
  viewportCoordsToSceneCoords: () => ({ x: 0, y: 0 }),
  newElementWith: (e: object, patch: object) => ({ ...e, ...patch }),
  CaptureUpdateAction: { IMMEDIATELY: "IMMEDIATELY" },
}));
afterEach(cleanup);

const box = { id: "el_n1", type: "rectangle", x: 100, y: 100, width: 160, height: 80, customData: { sdm: { id: "n1", type: "cache", profile: "redis" } } };
const app = (zoom: number, selected = true) => ({ scrollX: 0, scrollY: 0, zoom: { value: zoom }, selectedElementIds: selected ? { el_n1: true } : {} });

function setup() {
  const onDrill = vi.fn();
  render(<Whiteboard initial={[]} utilisation={{}} bottleneckGlow={false} onGraph={() => {}} onSelect={() => {}} onDrill={onDrill} onHandle={() => {}} reducedMotion />);
  act(() => onChange([box], app(1)));
  return { onDrill, canvas: screen.getByTestId("canvas") };
}

describe("opening a component's notes", () => {
  it("never happens from zooming out, pinching or double-clicking", () => {
    const { onDrill, canvas } = setup();
    fireEvent.wheel(canvas, { ctrlKey: true, deltaY: 120 }); // a trackpad pinch
    for (const zoom of [0.8, 0.5, 0.1]) act(() => onChange([box], app(zoom)));
    fireEvent.touchStart(canvas, { touches: [{ clientX: 0, clientY: 0 }, { clientX: 90, clientY: 90 }] });
    fireEvent.doubleClick(canvas);
    fireEvent.keyDown(canvas, { key: "-", ctrlKey: true });
    expect(onDrill).not.toHaveBeenCalled();
  });

  it("opens on Enter, and not while a label is being typed", () => {
    const { onDrill, canvas } = setup();
    fireEvent.keyDown(screen.getByLabelText("label editor"), { key: "Enter" });
    expect(onDrill).not.toHaveBeenCalled();
    fireEvent.keyDown(canvas, { key: "Enter" });
    expect(onDrill).toHaveBeenCalledWith("n1");
  });

  it("opens from the button on the selected component, which goes when nothing is selected", () => {
    const { onDrill } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Open notes" }));
    expect(onDrill).toHaveBeenCalledWith("n1");
    act(() => onChange([box], app(1, false)));
    expect(screen.queryByRole("button", { name: "Open notes" })).toBeNull();
  });
});

describe("the quick arrow type control", () => {
  const arrow = (id: string, extra: object = {}) => ({ id, type: "arrow", roundness: null, elbowed: false, ...extra });
  const state = (ids: string[], tool = "selection", type = "sharp") => ({ scrollX: 0, scrollY: 0, zoom: { value: 1 }, activeTool: { type: tool }, currentItemArrowType: type, selectedElementIds: Object.fromEntries(ids.map((i) => [i, true])) });
  const change = (els: unknown[], app: ReturnType<typeof state>) => { scene = els; appState = app; act(() => onChange(els, app)); };
  const button = (name: string) => screen.getByRole("button", { name });

  it("shows for the arrow tool or a selected arrow, and starts straight", () => {
    setup();
    expect(initialData.appState.currentItemArrowType).toBe("sharp");
    expect(screen.queryByRole("group", { name: "Arrow type" })).toBeNull();
    change([], state([], "arrow"));
    expect(button("Straight arrows").getAttribute("aria-pressed")).toBe("true");
    change([arrow("a", { roundness: { type: 2 } })], state(["a"]));
    expect(button("Curved arrows").getAttribute("aria-pressed")).toBe("true");
    change([arrow("a")], state([]));
    expect(screen.queryByRole("group", { name: "Arrow type" })).toBeNull();
  });

  it("sets the type for new arrows and curves or straightens the selected ones", () => {
    setup();
    updateScene.mockClear();
    const els = [arrow("a"), arrow("other"), arrow("bent", { elbowed: true })];
    change(els, state(["a", "bent"]));
    fireEvent.click(button("Curved arrows"));
    const sent = updateScene.mock.calls[0][0];
    expect(sent.appState).toEqual({ currentItemArrowType: "round" });
    expect(sent.elements.map((e: { roundness: unknown }) => e.roundness)).toEqual([{ type: 2 }, null, null]);
    change(sent.elements, state(["a"], "selection", "round"));
    fireEvent.click(button("Straight arrows"));
    expect(updateScene.mock.calls[1][0].elements[0].roundness).toBeNull();
  });

  it("leaves selected arrows alone for elbow, and says it is for new arrows only", () => {
    setup();
    updateScene.mockClear();
    change([arrow("a")], state(["a"]));
    expect(button("Elbow arrows").title).toContain("new arrows only");
    fireEvent.click(button("Elbow arrows"));
    expect(updateScene).toHaveBeenCalledWith({ appState: { currentItemArrowType: "elbow" } });
  });
});
