// @vitest-environment jsdom
// The zoom rule (GH-45): nothing that scales the canvas opens a component's notes. Excalidraw is a
// stand-in that hands back onChange, so the test drives the camera and selection itself.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Whiteboard from "./Whiteboard";

let onChange: (els: unknown[], app: unknown) => void;
vi.mock("@excalidraw/excalidraw/index.css", () => ({}));
vi.mock("@excalidraw/excalidraw", () => ({
  Excalidraw: (props: { onChange: typeof onChange }) => {
    onChange = props.onChange;
    return <div data-testid="canvas" tabIndex={0}><textarea aria-label="label editor" /></div>;
  },
  convertToExcalidrawElements: (x: unknown) => x,
  viewportCoordsToSceneCoords: () => ({ x: 0, y: 0 }),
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
