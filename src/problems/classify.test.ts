import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { cacheAside, moreApp, problem, replicas, result, start } from "./__fixtures__/problem";
import { classify, normalise, OTHER, pick, resultTags, structureTags } from "./classify";

const g = (nodes: object[], edges: object[] = []) => DesignGraph.parse({ version: 1, nodes, edges });
const n = (id: string, type: string, params: object = {}) => ({ id, type, profile: type === "client" ? "browser" : "generic", params });

describe("normalise", () => {
  it("ignores ids, labels and order", () => {
    const a = g([n("c", "client"), { ...n("x", "database"), label: "Main" }], [{ id: "e", from: "c", to: "x" }]);
    const b = g([n("db1", "database"), n("browser", "client")], [{ id: "zz", from: "browser", to: "db1" }]);
    expect(normalise(a)).toEqual(normalise(b));
    expect(normalise(a).edges[0]).toMatchObject({ from: "client", to: "database", missOf: false });
  });
});

describe("structureTags", () => {
  it("tags cache-aside, read-through, replicas, shards, queues and guards", () => {
    expect(structureTags(cacheAside)).toEqual(["cache:any", "cache:aside"]);
    const through = g([n("c", "client"), n("k", "cache"), n("d", "database")], [{ id: "e1", from: "c", to: "k" }, { id: "e2", from: "k", to: "d" }]);
    expect(structureTags(through)).toEqual(["cache:any", "cache:read-through"]);
    expect(structureTags(replicas)).toContain("db:replicas");
    expect(structureTags(g([n("d", "database", { shards: 4 })]))).toEqual(["db:sharded"]);
    const queued = g([n("a", "app_server", { maxQueue: 10 }), n("q", "queue"), n("w", "worker"), n("r", "rate_limiter")], [{ id: "e", from: "a", to: "q" }]);
    expect(structureTags(queued)).toEqual(["guard:bounded-queue", "guard:rate-limiter", "tier:workers", "write:async-queue"]);
  });

  it("calls the app tier scaled out against the start design when there is one", () => {
    expect(structureTags(moreApp, start)).toContain("tier:scale-out");
    expect(structureTags(start, start)).not.toContain("tier:scale-out");
    expect(structureTags(moreApp)).toContain("tier:scale-out");
    expect(structureTags(start)).not.toContain("tier:scale-out");
  });
});

describe("resultTags", () => {
  it("names the bottleneck, saturated nodes, failed invariants by test case, 429s and high lag", () => {
    const r = result({ p99: 400, util: { a: 0.3, d: 0.97 }, warnings: ["rate limited: r rejects 5%"], queueLagMs: { p50Ms: 100, p99Ms: 2500 } });
    expect(resultTags(start, r)).toEqual(["bottleneck:database", "errors:429", "fails:main.p99", "lag:high", "saturated:database"]);
    expect(resultTags(start, result({ util: { d: 0.9 } }))).toEqual(["bottleneck:database"]);
  });
});

describe("pick and classify", () => {
  it("tries the most specific predicate first and falls back to other", () => {
    const a = [{ id: "one", matches: ["x:a"], unless: [] }];
    const w = [{ id: "two", matches: ["x:a", "x:b"], unless: [] }];
    expect(pick(["x:a", "x:b"], a, w)).toEqual({ kind: "wrong", id: "two" });
    expect(pick(["x:a"], a, w)).toEqual({ kind: "approach", id: "one" });
    expect(pick(["x:c"], a, w)).toEqual(OTHER);
    expect(pick(["x:a"], [{ id: "one", matches: ["x:a"], unless: ["x:a"] }], [])).toEqual(OTHER);
  });

  it("classifies a design from its graph and every test case's result", () => {
    expect(classify(problem, cacheAside, [result()]).match).toEqual({ kind: "approach", id: "cache-aside" });
    const slow = [result(), result({ testCaseId: "spike", p99: 300 })];
    expect(classify(problem, moreApp, [result(), result({ p99: 300 })]).match).toEqual({ kind: "wrong", id: "more-app" });
    expect(classify(problem, moreApp, slow).tags).toContain("fails:spike.p99");
    expect(classify(problem, start, [result({ util: { d: 1.2 } })]).match).toEqual({ kind: "wrong", id: "nothing" });
    expect(classify(problem, start, [result()]).match).toEqual(OTHER);
  });
});
