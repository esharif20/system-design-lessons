import { describe, expect, it } from "vitest";
import { graphHash } from "@/src/contracts";
import { canvasToGraph } from "../toGraph";
import type { CanvasElement } from "../types";
import { keyOf, readRejected, reject, shown } from "./candidates";
import { suggest } from "./suggest";

const els = [
  { id: "app", type: "rectangle", customData: { sdm: { id: "app", type: "app_server", profile: "generic", params: {} } } },
  { id: "r", type: "rectangle" },
  { id: "r_t", type: "text", containerId: "r", text: "Redis x2" },
  { id: "a", type: "arrow", startBinding: { elementId: "app" }, endBinding: { elementId: "r" }, customData: { sdm: { id: "a" } } },
] as CanvasElement[];

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("candidates", () => {
  it("reading changes nothing: same scene, same graph, same hash", () => {
    const before = JSON.stringify(els);
    const g = canvasToGraph(els).graph;
    expect(suggest(els).length).toBeGreaterThan(0);
    expect(JSON.stringify(els)).toBe(before);
    expect(graphHash(canvasToGraph(els).graph)).toBe(graphHash(g));
  });

  it("keys a suggestion stably, and a rejection hides it for that board only", () => {
    const s = suggest(els);
    expect(suggest(els).map(keyOf)).toEqual(s.map(keyOf));
    const store = memory();
    const rejected = reject(store, "p1", s[0]);
    expect(shown(s, rejected)).toEqual(s.slice(1));
    expect(shown(s, readRejected(store, "p1"))).toEqual(s.slice(1));
    expect(shown(s, readRejected(store, "p2"))).toEqual(s);
  });

  it("holds suggestions in an interview until the learner runs", () => {
    const s = suggest(els);
    expect(shown(s, new Set(), { interview: true })).toEqual([]);
    expect(shown(s, new Set(), { interview: true, ran: true })).toEqual(s);
  });

  it("survives a broken store", () => {
    expect(readRejected({ getItem: () => "{oops", setItem: () => {} }, "p")).toEqual(new Set());
  });
});
