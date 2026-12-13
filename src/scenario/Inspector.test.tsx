// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GraphEdge, GraphNode } from "@/src/contracts/graph";
import { EdgeInspector, NodeInspector } from "./Inspector";

afterEach(cleanup);
const edge = GraphEdge.parse({ id: "e", from: "app", to: "queue", protocol: "http1_json", async: false });
const show = (over: object = {}) => {
  const onPatch = vi.fn();
  const { container } = render(<EdgeInspector edge={edge} fromLabel="Redirect service" toLabel="Click queue" fromType="app_server" toType="queue" onPatch={onPatch} {...over} />);
  return { onPatch, container };
};

describe("the arrow panel (GH-121)", () => {
  it("asks whether the caller waits, in plain words", () => {
    const { onPatch, container } = show();
    expect(screen.getByLabelText(/Waits for the reply/)).toHaveProperty("checked", true);
    fireEvent.click(screen.getByLabelText(/Sends and moves on/));
    expect(onPatch).toHaveBeenCalledWith({ async: true });
    expect(container.textContent).not.toMatch(/http1_json|async|fire and forget/i);
  });
  it("puts the rest under More settings in the tour, each with a line on what it does", () => {
    const { container } = show({ brief: true });
    const more = screen.getByText("More settings").closest("details")!;
    expect(more.open).toBe(false);
    for (const label of ["Protocol", "Calls per request", "Turn", "Requests that take this arrow"]) expect(more.textContent).toContain(label);
    expect(more.querySelectorAll("p").length).toBeGreaterThanOrEqual(4);
    expect(more.contains(screen.getByLabelText(/Waits for the reply/))).toBe(false);
    expect([...container.querySelectorAll("details")].every((d) => !d.open)).toBe(true);
  });
  it("shows them at once elsewhere", () => {
    show();
    expect(screen.queryByText("More settings")).toBeNull();
  });
});

describe("the box panel", () => {
  const node = GraphNode.parse({ id: "app_server_1pvgso", type: "app_server", profile: "node", params: {} });
  const panel = (label?: string) => render(<NodeInspector node={node} label={label} onProfile={vi.fn()} onParam={vi.fn()} onDrill={vi.fn()} />).container;
  it("names the box as the board does, with what kind it is, and never by its id", () => {
    expect(panel("Redirect service").textContent).toMatch(/^Redirect serviceApp server/);
    cleanup();
    expect(panel("App server").textContent).not.toMatch(/App serverApp server|1pvgso/);
  });
});
