// @vitest-environment jsdom
// The zoom rule (GH-45): nothing that scales the canvas opens a component's notes. Excalidraw is a
// stand-in that hands back onChange, so the test drives the camera and selection itself.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectionDot } from "./connectionDot";
import { EdgeInspector } from "./Inspector";
import { Palette } from "./Palette";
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
    return <div data-testid="canvas" className="excalidraw" tabIndex={0}><textarea aria-label="label editor" /></div>;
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

describe("tool keys from beside the board", () => {
  // Excalidraw hears keys only while it has focus, so this counts what reaches it.
  function beside() {
    const onPatch = vi.fn();
    const edge = { id: "e1", from: "a", to: "b", protocol: "http1_json" as const, fanout: 1, order: 0, async: false };
    render(<>
      <Whiteboard initial={[]} utilisation={{}} bottleneckGlow={false} onGraph={() => {}} onSelect={() => {}} onDrill={() => {}} onHandle={() => {}} reducedMotion />
      <EdgeInspector edge={edge} fromLabel="A" toLabel="B" onPatch={onPatch} />
      <Palette palette={["cache"]} onAdd={() => {}} rail labelled />
      <button type="button">Elsewhere</button>
    </>);
    const canvas = screen.getByTestId("canvas");
    const heard: string[] = [];
    canvas.addEventListener("keydown", (e) => heard.push((e as KeyboardEvent).key));
    const press = (el: HTMLElement, key: string, init = {}) => { el.focus(); fireEvent.keyDown(el, { key, ...init }); };
    return { canvas, heard, press, onPatch, field: screen.getByPlaceholderText(/all \(or/) as HTMLInputElement };
  }
  it("reach the board from a tick box or a slider in the panel, and from the component bar", () => {
    const { canvas, heard, press } = beside();
    for (const el of [screen.getByLabelText(/Sends and moves on/), screen.getByRole("slider", { name: /Calls per request/ }), screen.getByRole("button", { name: "Cache" })]) {
      press(el, "5");
      expect(document.activeElement).toBe(canvas);
    }
    expect(heard).toEqual(["5", "5", "5"]);
  });
  it("stay in a text field, which Enter or Escape leaves for the board with its text kept", () => {
    for (const key of ["Enter", "Escape"]) {
      const { canvas, heard, press, onPatch, field } = beside();
      press(field, "5");
      expect(document.activeElement).toBe(field);
      fireEvent.change(field, { target: { value: "read" } });
      press(field, key);
      expect(document.activeElement).toBe(canvas);
      expect(onPatch).toHaveBeenCalledWith({ ops: ["read"] });
      expect(heard).toEqual([]);
      cleanup();
    }
  });
  it("leave every other key, shortcut and control alone", () => {
    const { heard, press } = beside();
    const tick = screen.getByLabelText(/Sends and moves on/);
    for (const key of ["Delete", "Backspace", "Enter", " ", "ArrowRight", "s"]) press(tick, key);
    press(tick, "a", { metaKey: true });
    press(screen.getByRole("button", { name: "Elsewhere" }), "5");
    expect(heard).toEqual([]);
  });
});

describe("the connection dots", () => {
  const group = { x: 0, y: 0, w: 168, h: 94 };
  const SIDES = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] as const;
  it("leave all of a small box free to drag", () => {
    for (const zoom of [0.2, 0.4, 0.6]) for (const [fx, fy] of SIDES) {
      const d = connectionDot(group, zoom, fx, fy);
      const r = d.size / 2;
      const outside = d.x + r <= 0 || d.x - r >= group.w * zoom || d.y + r <= 0 || d.y - r >= group.h * zoom;
      expect(outside, `${zoom} ${fx},${fy}`).toBe(true);
    }
  });
  it("sit on the edge of a box with room for them, and always start the arrow on the edge", () => {
    for (const [fx, fy] of SIDES) {
      expect(connectionDot(group, 1, fx, fy)).toEqual({ x: 168 * fx, y: 94 * fy, size: 16 });
    }
  });
});

describe("the quick arrow type control", () => {
  const arrow = (id: string, extra: object = {}) => ({ id, type: "arrow", roundness: null, elbowed: false, ...extra });
  const state = (ids: string[], tool = "selection", type = "sharp") => ({ scrollX: 0, scrollY: 0, zoom: { value: 1 }, activeTool: { type: tool }, currentItemArrowType: type, selectedElementIds: Object.fromEntries(ids.map((i) => [i, true])) });
  const change = (els: unknown[], app: ReturnType<typeof state>) => { scene = els; appState = app; act(() => onChange(els, app)); };
  const button = (name: string) => screen.getByRole("button", { name });

  it("shows for the arrow tool or a selected arrow, and starts curved", () => {
    setup();
    expect(initialData.appState.currentItemArrowType).toBe("round");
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
