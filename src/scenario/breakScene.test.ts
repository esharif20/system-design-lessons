import { expect, it } from "vitest";
import type { DesignGraph, SimResult } from "@/src/contracts";
import { FAULT_AT, frame, layout } from "./breakScene";

const graph = {
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "generic", params: {} },
    { id: "app", type: "app_server", profile: "generic", params: {} },
    { id: "cache", type: "cache", profile: "generic", params: {} },
    { id: "db", type: "database", profile: "generic", params: {} },
  ],
  edges: [
    { id: "e1", from: "c", to: "app", protocol: "http1_json", fanout: 1, order: 0, async: false },
    { id: "e2", from: "app", to: "cache", protocol: "http1_json", fanout: 1, order: 0, async: false },
    { id: "e3", from: "app", to: "db", protocol: "http1_json", fanout: 1, order: 1, async: false },
  ],
} as DesignGraph;
const result = (u: Record<string, number>): SimResult => ({ nodes: Object.entries(u).map(([id, utilisation]) => ({ id, utilisation, throughputRps: utilisation * 1000, bottleneck: false })) }) as SimResult;
const before = result({ app: 0.4, cache: 0.3, db: 0.5 });
const after = result({ app: 0.5, cache: 0, db: 1.6 });

it("lays the learner's graph out by depth from the clients", () => {
  const { entities, links } = layout(graph, (id) => id.toUpperCase());
  const at = Object.fromEntries(entities.map((e) => [e.id, e.at]));
  expect(at.c[0]).toBe(0);
  expect(at.app[0]).toBe(6);
  expect(at.cache[0]).toBe(12);
  expect(at.db).toEqual([12, 4]);
  expect(entities.find((e) => e.id === "db")!.label).toBe("DB");
  expect(links.map((l) => l.id)).toEqual(["e1", "e2", "e3"]);
});

it("starts at the before numbers, with nothing down", () => {
  const v = frame(graph, before, after, ["cache"], 0);
  expect(v.down).toEqual([]);
  expect(v.util.db).toBeCloseTo(0.5);
  expect(v.links.e2).toBe("active");
  expect(v.flags).toEqual([]);
});

it("ends at the after numbers: the broken part down, its edges cut, the saturated store flagged with a queue", () => {
  const v = frame(graph, before, after, ["cache"], 1);
  expect(v.down).toEqual(["cache"]);
  expect(v.links.e2).toBe("cut");
  expect(v.flows.some((f) => f.link === "e2")).toBe(false);
  expect(v.util.db).toBeCloseTo(1.6);
  expect(v.flags).toContainEqual({ at: "cache", text: "down", level: "bad" });
  expect(v.flags).toContainEqual({ at: "db", text: "saturated, 160%", level: "bad" });
  expect(v.held.db).toBeGreaterThan(1);
  expect(v.flows.find((f) => f.link === "e3")!.op).toBe("fail");
});

it("climbs between the two after the fault", () => {
  const mid = frame(graph, before, after, ["cache"], (1 + FAULT_AT) / 2);
  expect(mid.util.db).toBeGreaterThan(0.5);
  expect(mid.util.db).toBeLessThan(1.6);
});
