import { describe, expect, it } from "vitest";
import type { ComponentType } from "@/src/contracts/components";
import { DesignGraph } from "@/src/contracts/graph";
import { loadProblem } from "@/src/problems/load";
import { DEFAULT_PROFILE } from "@/src/whiteboard/kit";
import { extraLines, markSkeletons, missingLines, settingLines, structuralDiff } from "./compare";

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
    expect(extraLines(cacheAside, plainDesign)).toEqual(["Not in the reference: a cache."]);
    expect(extraLines(plainDesign, cacheAside)).toEqual([]);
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
  expect(markSkeletons(els, new Set(["db"]))).toMatchObject([{ id: "mark_db", x: -10, y: 0, width: 130, height: 80, strokeStyle: "solid", strokeColor: "#004add" }]);
  expect(markSkeletons(els, new Set(["db"]), new Set(["db"]))).toMatchObject([{ strokeStyle: "dashed", strokeColor: "#004add" }]);
  expect(markSkeletons(els, new Set(), new Set(["db"]))).toMatchObject([{ strokeStyle: "dashed", strokeColor: "#5b6472" }]);
  expect(markSkeletons(els, new Set())).toEqual([]);
});

// .tsf/review/GH-76.md: duplicates of one type.
describe("several parts of one type", () => {
  const apps = (n: number) => graph(Array.from({ length: n }, (_, i) => node(`a${i}`, "app_server")));

  it("counts surplus copies rather than calling the type absent from the reference", () => {
    expect(extraLines(apps(3), apps(1))).toEqual(["Yours has 3 app servers; the reference has 1."]);
    expect(extraLines(graph([node("q1", "queue"), node("q2", "queue")]), apps(0))).toEqual(["Not in the reference: 2 queues."]);
  });

  it("says how many copies of an absent part there are", () => {
    const two = graph(
      [node("a", "app_server"), node("k1", "cache"), node("k2", "cache"), node("d", "database")],
      [["a", "k1"], ["a", "k2"], ["k1", "d"], ["k2", "d"]],
    );
    const mine = graph([node("a", "app_server"), node("d", "database")], [["a", "d"]]);
    expect(missingLines(mine, two)[0]).toBe("The reference puts 2 caches between the app server and the database.");
  });

  it("words every connection of an absent part, not just the first", () => {
    const ref = graph(
      [node("a", "app_server"), node("g", "api_gateway"), node("q", "queue"), node("w", "worker")],
      [["a", "q"], ["g", "q"], ["q", "w"]],
    );
    const mine = graph([node("a", "app_server"), node("g", "api_gateway"), node("w", "worker")]);
    expect(missingLines(mine, ref)).toEqual([
      "The reference puts a queue between the app server and the worker.",
      "The reference also connects the API gateway to the queue.",
    ]);
  });

  it("words the connection between two absent parts once", () => {
    const ref = graph([node("a", "app_server"), node("q", "queue"), node("w", "worker")], [["a", "q"], ["q", "w"]]);
    expect(missingLines(graph([node("a", "app_server")]), ref)).toEqual([
      "The reference puts a queue between the app server and the worker.",
      "The reference adds a worker after the queue.",
    ]);
  });

  it("pairs copies with equal settings, whatever their order", () => {
    const mine = graph([node("x", "database", { replicas: 3 }), node("y", "database")]);
    const ref = graph([node("d1", "database"), node("d2", "database", { replicas: 3 })]);
    expect(settingLines(mine, ref)).toEqual([]);
  });

  it("says a repeated setting difference once, with its count", () => {
    const mine = graph([node("x", "database"), node("y", "database")]);
    const ref = graph([node("d1", "database", { replicas: 3 }), node("d2", "database", { replicas: 3 })]);
    expect(settingLines(mine, ref)).toEqual(["2 of the reference's databases have 3 replicas; yours have 1."]);
  });

  it("pairs the connected copy and leaves the stray as the extra", () => {
    const mine = graph(
      [node("stray", "app_server"), node("c", "client"), node("wired", "app_server"), node("d", "database")],
      [["c", "wired"], ["wired", "d"]],
    );
    expect(structuralDiff(mine, plainDesign).extra.nodes.map((n) => n.id)).toEqual(["stray"]);
  });
});
