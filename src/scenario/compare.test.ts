import { describe, expect, it } from "vitest";
import type { ComponentType } from "@/src/contracts/components";
import { DesignGraph } from "@/src/contracts/graph";
import { loadProblem } from "@/src/problems/load";
import { DEFAULT_PROFILE } from "@/src/whiteboard/kit";
import { extraLine, markSkeletons, missingLines, settingLines, structuralDiff } from "./compare";

const node = (id: string, type: ComponentType, params: Record<string, number> = {}) => ({ id, type, profile: DEFAULT_PROFILE[type], params });
const graph = (nodes: ReturnType<typeof node>[], edges: [string, string, Record<string, unknown>?][] = []) =>
  DesignGraph.parse({ version: 1, nodes, edges: edges.map(([from, to, o], i) => ({ id: `${from}_${to}_${i}`, from, to, ...o })) });

const plainDesign = graph([node("c", "client"), node("a", "app_server"), node("d", "database")], [["c", "a"], ["a", "d"]]);
const cacheAside = graph(
  [node("c", "client"), node("a", "app_server"), node("k", "cache"), node("d", "database")],
  [["c", "a"], ["a", "k", { id: "hit" }], ["a", "d", { missOf: "hit", order: 1 }], ["a", "d"]],
);
const types = (ns: { type: string }[]) => ns.map((n) => n.type);

describe("structural diff", () => {
  it("splits parts into same, missing and extra", () => {
    const mine = graph([node("c", "client"), node("a", "app_server"), node("q", "queue")], [["c", "a"], ["a", "q"]]);
    const d = structuralDiff(mine, plainDesign);
    expect(types(d.same.nodes)).toEqual(["client", "app_server"]);
    expect(types(d.missing.nodes)).toEqual(["database"]);
    expect(types(d.extra.nodes)).toEqual(["queue"]);
    expect(d.same.edges).toHaveLength(1);
    expect(d.missing.edges.map((e) => e.to)).toEqual(["d"]);
    expect(d.extra.edges.map((e) => e.to)).toEqual(["q"]);
  });

  it("counts duplicates as a multiset", () => {
    const two = graph([node("a1", "app_server"), node("a2", "app_server")]);
    const one = graph([node("a", "app_server")]);
    expect(structuralDiff(one, two).missing.nodes).toHaveLength(1);
    expect(structuralDiff(two, one).extra.nodes).toHaveLength(1);
    expect(missingLines(one, two)).toEqual(["The reference has 2 app servers; yours has 1."]);
  });

  it("takes several edges between the same two types as one connection", () => {
    expect(structuralDiff(plainDesign, cacheAside).missing.edges.map((e) => e.to)).toEqual(["k"]);
  });

  it("handles an empty board", () => {
    const d = structuralDiff(graph([]), plainDesign);
    expect(d.missing.nodes).toHaveLength(3);
    expect(d.missing.edges).toHaveLength(2);
    expect(d.same.nodes).toEqual([]);
    expect(d.extra.nodes).toEqual([]);
  });
});

describe("the plain lines", () => {
  it("places a cache-aside cache between the app server and the store behind it", () => {
    expect(missingLines(plainDesign, cacheAside)).toEqual(["The reference puts a cache between the app server and the database."]);
  });

  it("names a connection that is missing between parts the learner has", () => {
    const loose = graph([node("c", "client"), node("a", "app_server"), node("d", "database")], [["c", "a"]]);
    expect(missingLines(loose, plainDesign)).toEqual(["The reference connects the app server to the database; yours does not."]);
  });

  it("names extras without calling anything wrong", () => {
    expect(extraLine(cacheAside, plainDesign)).toBe("Not in the reference: a cache.");
    expect(extraLine(plainDesign, cacheAside)).toBeNull();
    expect(missingLines(plainDesign, cacheAside).join(" ")).not.toMatch(/wrong/i);
  });

  // Two of the three approaches here add no part at all, only copies.
  it("says how a practice approach differs from the start design", () => {
    const p = loadProblem("one-database-melts");
    const lines = (id: string) => {
      const ref = p.approaches.find((a) => a.id === id)!.graph!;
      return [...missingLines(p.start!, ref), ...settingLines(p.start!, ref)];
    };
    expect(lines("cache-aside")).toEqual(["The reference puts a cache between the app server and the database."]);
    expect(lines("read-replicas")).toEqual(["The reference's database has 3 replicas; yours has 1."]);
    expect(lines("shard")).toEqual(["The reference's database has 3 shards; yours has 1."]);
  });
});

it("boxes each marked component's whole group", () => {
  const els = [
    { id: "m", type: "rectangle", x: 10, y: 20, width: 100, height: 50, groupIds: ["g"], customData: { sdm: { id: "db", type: "database" } } },
    { id: "p", type: "ellipse", x: 0, y: 10, width: 30, height: 30, groupIds: ["g"], customData: { sdmPart: { of: "db" } } },
    { id: "o", type: "rectangle", x: 500, y: 0, width: 10, height: 10, groupIds: ["h"], customData: { sdm: { id: "other", type: "cache" } } },
  ];
  expect(markSkeletons(els, new Set(["db"]))).toMatchObject([{ id: "mark_db", x: -10, y: 0, width: 130, height: 80, strokeStyle: "dashed" }]);
  expect(markSkeletons(els, new Set())).toEqual([]);
});
