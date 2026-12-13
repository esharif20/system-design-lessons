// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectLayer, edgeToward } from "./ConnectLayer";

afterEach(cleanup);
const at = (id: string, x: number) => ({ key: `el_${id}`, sdmId: id, x, y: 0, w: 100, h: 60, group: { x, y: 0, w: 100, h: 60 } });
const boxes = [at("app", 0), at("db", 300), at("queue", 600)];
function setup(over: object = {}) {
  const onConnect = vi.fn();
  const onDrag = vi.fn();
  const layer = (more: object = {}) => <ConnectLayer connect={{ from: "app", to: "db", nameOf: (id) => id, onConnect }} boxes={boxes} view={{ scrollX: 0, scrollY: 0, zoom: 1 }} missed={0} reducedMotion onDrag={onDrag} {...over} {...more} />;
  const { rerender, container } = render(layer());
  return { onConnect, onDrag, container, again: (more: object) => rerender(layer(more)), note: () => screen.getByRole("status").textContent };
}
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("drawing the arrow a step asks for (GH-121)", () => {
  it("joins two boxes pressed one after the other, right or wrong", () => {
    const { onConnect, note } = setup();
    press(/Start an arrow at app/);
    expect(note()).toBe("Now press db");
    press(/End the arrow at db/);
    expect(onConnect).toHaveBeenLastCalledWith("app", "db");
    press(/Start an arrow at app/);
    press(/End the arrow at queue/);
    expect(onConnect).toHaveBeenLastCalledWith("app", "queue");
  });
  it("says where to start when the first press is on another box, or on none", () => {
    const { onConnect, note, again } = setup();
    press(/Start an arrow at queue/);
    expect(note()).toBe("Start here, at app");
    press(/Start an arrow at app/);
    again({ missed: 1 });
    expect(note()).toBe("Start here, at app");
    expect(onConnect).not.toHaveBeenCalled();
  });
  it("hands a press that moves to the board, and does not count it as a press on the box", () => {
    const { onDrag, onConnect, note } = setup();
    const app = screen.getByRole("button", { name: /Start an arrow at app/ });
    fireEvent.pointerDown(app, { button: 0, buttons: 1, clientX: 50, clientY: 30 });
    fireEvent.pointerMove(app, { buttons: 1, clientX: 52, clientY: 30 });
    expect(onDrag).not.toHaveBeenCalled();
    fireEvent.pointerMove(app, { buttons: 1, clientX: 90, clientY: 30 });
    fireEvent.pointerMove(app, { buttons: 1, clientX: 99, clientY: 30 });
    expect(onDrag).toHaveBeenCalledTimes(1);
    expect(onDrag.mock.calls[0][1]).toEqual({ x: 50, y: 30 });
    fireEvent.click(app);
    expect(note()).toBe("");
    expect(onConnect).not.toHaveBeenCalled();
  });
  it("puts the handle on the edge that faces the other box", () => {
    expect(edgeToward({ left: 0, top: 0, width: 100, height: 60 }, { left: 300, top: 0, width: 100, height: 60 })).toEqual({ x: 100, y: 30, turn: 0 });
    expect(edgeToward({ left: 0, top: 0, width: 100, height: 60 }, { left: 0, top: 200, width: 100, height: 60 })).toEqual({ x: 50, y: 60, turn: 90 });
  });
});
