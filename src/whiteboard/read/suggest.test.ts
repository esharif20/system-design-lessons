import { describe, expect, it } from "vitest";
import { canvasToGraph } from "../toGraph";
import type { CanvasElement } from "../types";
import { accept, suggest } from "./suggest";

const comp = (id: string, type: string, extra: object = {}) => ({ id, type: "rectangle", customData: { sdm: { id, type, profile: type === "client" ? "browser" : "generic", params: {} } }, ...extra });
const box = (id: string, label: string, extra: object = {}) => [{ id, type: "rectangle", ...extra }, { id: `${id}_t`, type: "text", containerId: id, text: label }];
const arrow = (id: string, from: string | null, to: string | null, extra: object = {}) => ({ id, type: "arrow", startBinding: from ? { elementId: from } : null, endBinding: to ? { elementId: to } : null, customData: { sdm: { id } }, ...extra });

describe("plain labelled boxes", () => {
  it("suggests a type for a box labelled Redis, and only once accepted is it in the graph", () => {
    const els = [comp("app", "app_server"), ...box("r", "Redis"), arrow("a", "app", "r")] as CanvasElement[];
    expect(canvasToGraph(els).graph.nodes.map((n) => n.id)).toEqual(["app"]);
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "node", elementId: "r", type: "cache", profile: "redis" })]);
    const g = canvasToGraph(accept(els, s)).graph;
    expect(g.nodes.map((n) => [n.id, n.type])).toEqual([["app", "app_server"], ["r", "cache"]]);
    expect(g.edges.map((e) => [e.from, e.to])).toEqual([["app", "r"]]);
  });

  it("leaves palette components, unlabelled boxes and notes alone", () => {
    const els = [comp("db", "database"), { id: "blank", type: "rectangle" }, { id: "note", type: "text", text: "Redis" }, ...box("x", "Input safety check")] as CanvasElement[];
    expect(suggest(els)).toEqual([]);
  });
});

describe("near-miss arrows", () => {
  const at = (x: number, y: number) => ({ x, y, width: 100, height: 60 });
  it("binds an end that stops within 24 px of exactly one component", () => {
    const els = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(300, 0)), arrow("a", "app", null, { x: 106, y: 30, width: 180, height: 0 })] as CanvasElement[];
    expect(canvasToGraph(els).graph.edges).toEqual([]);
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "bind", arrowId: "a", end: "end", elementId: "db" })]);
    expect(canvasToGraph(accept(els, s)).graph.edges.map((e) => [e.from, e.to])).toEqual([["app", "db"]]);
  });

  it("asks nothing when the end is far off, or when two components are in reach", () => {
    const far = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(400, 0)), arrow("a", "app", null, { x: 106, y: 30, width: 180, height: 0 })] as CanvasElement[];
    expect(suggest(far)).toEqual([]);
    const two = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(300, 0)), comp("c", "cache", at(300, 70)), arrow("a", "app", null, { x: 106, y: 30, width: 200, height: 35 })] as CanvasElement[];
    expect(suggest(two)).toEqual([]);
  });
});
