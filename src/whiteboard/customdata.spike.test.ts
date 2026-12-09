// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

// jsdom has no canvas; Excalidraw probes getContext("2d") at import time.
HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
const { convertToExcalidrawElements, restoreElements, serializeAsJSON } = await import(
  "@excalidraw/excalidraw"
);

// GH-4 spike: does customData and arrow binding survive save -> reload?
function build() {
  return convertToExcalidrawElements([
    { type: "rectangle", id: "a", x: 0, y: 0, width: 120, height: 60, customData: { sdm: { type: "app_server", id: "n1" } } },
    { type: "rectangle", id: "b", x: 300, y: 0, width: 120, height: 60, customData: { sdm: { type: "database", id: "n2" } } },
    {
      type: "arrow", id: "e", x: 120, y: 30, width: 180, height: 0,
      start: { id: "a" }, end: { id: "b" },
      customData: { sdm: { protocol: "http1_json" } },
    },
  ]);
}

describe("excalidraw customData and bindings (spike)", () => {
  it("survive serialise -> parse -> restore", () => {
    const json = serializeAsJSON(build(), { viewBackgroundColor: "#fff" } as never, {}, "local");
    const parsed = JSON.parse(json);
    const restored = restoreElements(parsed.elements, null);
    const find = (pred: (el: any) => boolean) => restored.find(pred) as any;
    const a = find((el) => el.customData?.sdm?.id === "n1");
    const b = find((el) => el.customData?.sdm?.id === "n2");
    const e = find((el) => el.type === "arrow");
    expect(a.customData).toEqual({ sdm: { type: "app_server", id: "n1" } });
    expect(b.customData).toEqual({ sdm: { type: "database", id: "n2" } });
    expect(e.customData).toEqual({ sdm: { protocol: "http1_json" } });
    // Bindings point at the bound shapes, so a node id is reachable from an arrow.
    expect(e.startBinding.elementId).toBe(a.id);
    expect(e.endBinding.elementId).toBe(b.id);
    expect(a.boundElements).toEqual(expect.arrayContaining([expect.objectContaining({ id: e.id, type: "arrow" })]));
    expect(b.boundElements).toEqual(expect.arrayContaining([expect.objectContaining({ id: e.id, type: "arrow" })]));
  });
});
