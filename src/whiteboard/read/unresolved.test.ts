import { describe, expect, it } from "vitest";
import type { CanvasElement } from "../types";
import { LOG_MAX, logUnresolved, readLog, unresolvedLabels } from "./unresolved";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("unresolved labels", () => {
  it("lists plain labelled boxes no alias places, not the ones it does", () => {
    const els = [
      { id: "a", type: "rectangle" }, { id: "a_t", type: "text", containerId: "a", text: "Input safety check" },
      { id: "b", type: "rectangle" }, { id: "b_t", type: "text", containerId: "b", text: "Redis" },
      { id: "c", type: "rectangle", customData: { sdm: { id: "c", type: "cache", profile: "generic", params: {} } } }, { id: "c_t", type: "text", containerId: "c", text: "Mystery" },
    ] as CanvasElement[];
    expect(unresolvedLabels(els)).toEqual(["Input safety check"]);
  });

  it("counts labels on this device, once per read, and keeps the most seen", () => {
    const store = memory();
    logUnresolved(store, ["Safety  check", "safety check"]);
    logUnresolved(store, ["Safety check", "Ranker"]);
    expect(readLog(store)).toEqual({ "safety check": 2, ranker: 1 });
    logUnresolved(store, Array.from({ length: LOG_MAX + 5 }, (_, i) => `label ${i}`));
    const log = readLog(store);
    expect(Object.keys(log)).toHaveLength(LOG_MAX);
    expect(log["safety check"]).toBe(2);
  });
});
