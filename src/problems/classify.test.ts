import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { cacheAside, moreApp, problem, replicas, result, start } from "./__fixtures__/problem";
import { classify, classifyModel, modelTags, normalise, OTHER, pick, resultTags, structureTags } from "./classify";
import { model, modelProblem } from "./__fixtures__/modelProblem";
import { DataModel as DM } from "@/src/contracts";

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
    expect(structureTags(cacheAside)).toEqual(["cache:any", "cache:aside", "tier:single"]);
    const through = g([n("c", "client"), n("k", "cache"), n("d", "database")], [{ id: "e1", from: "c", to: "k" }, { id: "e2", from: "k", to: "d" }]);
    expect(structureTags(through)).toEqual(["cache:any", "cache:read-through"]);
    expect(structureTags(replicas)).toContain("db:replicas");
    expect(structureTags(g([n("d", "database", { shards: 4 })]))).toEqual(["db:sharded"]);
    const queued = g([n("a", "app_server", { maxQueue: 10 }), n("q", "queue"), n("w", "worker"), n("r", "rate_limiter")], [{ id: "e", from: "a", to: "q" }]);
    expect(structureTags(queued)).toEqual(["guard:bounded-queue", "guard:rate-limiter", "tier:single", "tier:workers", "write:async-queue"]);
  });

  it("calls the app tier scaled out against the start design when there is one", () => {
    expect(structureTags(moreApp, start)).toContain("tier:scale-out");
    expect(structureTags(start, start)).not.toContain("tier:scale-out");
    expect(structureTags(moreApp)).toContain("tier:scale-out");
    expect(structureTags(start)).not.toContain("tier:scale-out");
  });
});

describe("structureTags for fan-out, machine size, parallel calls and models", () => {
  const kinds = new Map([["read", "read"], ["post", "write"]] as const);
  it("tells fan-out on read from fan-out on write by the operations an edge carries", () => {
    const fan = (ops?: string[]) => g([n("a", "app_server"), n("d", "database")], [{ id: "e", from: "a", to: "d", fanout: 10, ...(ops ? { ops } : {}) }]);
    expect(structureTags(fan(["read"]), undefined, kinds)).toContain("fanout:on-read");
    expect(structureTags(fan(["post"]), undefined, kinds)).not.toContain("fanout:on-read");
    expect(structureTags(fan(["post"]), undefined, kinds)).toContain("fanout:on-write");
    expect(structureTags(fan(), undefined, kinds)).toEqual(expect.arrayContaining(["fanout:on-read", "fanout:on-write"]));
  });

  it("names one machine, big machines and more load balancers", () => {
    expect(structureTags(g([n("a", "app_server", { concurrency: 32 })]))).toEqual(["tier:scale-up", "tier:single"]);
    expect(structureTags(g([n("a", "app_server", { instances: 4, concurrency: 4 })]))).toEqual(["tier:scale-out"]);
    const lb = (instances: number) => g([n("l", "load_balancer", { instances })]);
    expect(structureTags(lb(3), lb(1))).toContain("lb:scale-out");
    expect(structureTags(lb(1), lb(1))).not.toContain("lb:scale-out");
  });

  it("finds two calls for the same operation in one order group, and not calls for different ones", () => {
    const two = (a: object, b: object) => g([n("a", "app_server"), n("x", "database"), n("y", "cache")], [{ id: "e1", from: "a", to: "x", ...a }, { id: "e2", from: "a", to: "y", ...b }]);
    expect(structureTags(two({}, {}), undefined, kinds)).toContain("calls:parallel");
    expect(structureTags(two({ ops: ["read"] }, { ops: ["post"] }), undefined, kinds)).not.toContain("calls:parallel");
    expect(structureTags(two({}, { order: 1 }), undefined, kinds)).not.toContain("calls:parallel");
  });

  it("compares model speed and concurrency against the start design", () => {
    const llm = (params: object) => g([{ id: "m", type: "llm_call", profile: "claude_sonnet", params }]);
    expect(structureTags(llm({ serviceMs: 1000 }), llm({ serviceMs: 3000 }))).toEqual(["llm:faster"]);
    expect(structureTags(llm({ serviceMs: 3000, concurrency: 300 }), llm({ serviceMs: 3000, concurrency: 100 }))).toEqual(["llm:more-concurrency"]);
    expect(structureTags(llm({ serviceMs: 1000 }))).toEqual([]);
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

describe("modelTags and classifyModel", () => {
  it("tags store kinds, several stores and each relationship's storage", () => {
    expect(modelTags(DM.parse(model("copied")))).toEqual(["rel:author.copied", "store:relational"]);
    const two = DM.parse({ ...model("reference"), stores: [{ id: "s", kind: "graph" }, { id: "t", kind: "document" }] });
    expect(modelTags(two)).toEqual(["rel:author.reference", "store:document", "store:graph", "stores:many"]);
  });

  it("picks the most specific matching design, with failed checks as tags", () => {
    expect(classifyModel(modelProblem, DM.parse(model("reference", "document")), []).match).toEqual({ kind: "approach", id: "refs-doc" });
    const c = classifyModel(modelProblem, DM.parse(model("copied")), ["cheap-rename"]);
    expect(c.match).toEqual({ kind: "wrong", id: "copy" });
    expect(c.tags).toContain("fails:counts.cheap-rename");
  });
});
