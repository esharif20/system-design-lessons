import { describe, expect, it } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { simulate } from "@/src/sim/des";
import { caseResult, addVersion, boardDiff, makeVersion, checkValue } from "./versions";

const s = loadScenario("slice.video-streaming.play-position.mid");
const graph = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const run = (g: DesignGraph) => s.testCases.map((tc) => simulate(g, tc, { maxRequests: 3000 }));

describe("versions", () => {
  it("record how a board did on every case", () => {
    const v = makeVersion(1, graph("one-database"), s.testCases, run(graph("one-database")));
    expect(v.passed).toBe(false);
    expect(v.cases).toHaveLength(s.testCases.length);
    expect(v.cases[0].failed.length).toBeGreaterThan(0);
    expect(v.cases[0].p99Ms.resume).toBeGreaterThan(0);
  });
  it("number a changed board as a new version and an unchanged one as the same", () => {
    const one = makeVersion(0, graph("one-database"), s.testCases, run(graph("one-database")));
    const ref = makeVersion(0, graph("cache-and-log"), s.testCases, run(graph("cache-and-log")));
    let list = addVersion([], one);
    list = addVersion(list, one);
    expect(list.map((v) => v.n)).toEqual([1]);
    list = addVersion(list, ref);
    expect(list.map((v) => [v.n, v.passed])).toEqual([[1, false], [2, true]]);
  });
  it("say what changed on the board in the palette's words", () => {
    const d = boardDiff(graph("one-database"), graph("cache-and-log"));
    expect(d).toEqual(expect.arrayContaining(["Cache added", "Queue added", "Worker added", "Database: postgres → cassandra"]));
    expect(boardDiff(graph("one-database"), graph("sharded-database"))).toContain("Database: shards default → 8");
  });
});

describe("check values", () => {
  it("read the number each check is judged on", async () => {
    const { checkValue } = await import("./versions");
    const v = makeVersion(1, graph("cache-and-log"), s.testCases, run(graph("cache-and-log")));
    const tc = s.testCases[0];
    const c = v.cases[0];
    expect(checkValue(tc.invariants.find((i) => i.id === "resume_p99")!, c, v.costUsd)).toBe(c.p99Ms.resume);
    expect(checkValue({ id: "b", kind: "monthly_cost_below", usd: 1 }, c, v.costUsd)).toBe(v.costUsd);
  });
});

it("keeps the served rate, so the throughput check shows a number", () => {
  const c = caseResult({ id: "t", invariants: [] } as never, { invariants: [], ops: { a: { p99Ms: 1, errorRate: 0, throughputRps: 700 }, b: { p99Ms: 1, errorRate: 0, throughputRps: 300 } } } as never);
  expect(checkValue({ id: "x", kind: "throughput_at_least", rps: 900 }, c, 0)).toBe(1000);
});

it("prints the error rate its check was judged on, not the worst operation's", () => {
  const inv = { id: "errors", kind: "error_rate_below" as const, max: 0.01 };
  const ops = { lookup: { p99Ms: 1, errorRate: 0, throughputRps: 990 }, streak: { p99Ms: 1, errorRate: 0.413, throughputRps: 6 } };
  const c = caseResult({ id: "t", invariants: [inv] } as never, { invariants: [{ id: "errors", pass: true, actual: 0.0046, threshold: 0.01, label: "" }], ops } as never);
  expect(checkValue(inv, c, 0)).toBe(0.0046);
  expect(c.pass).toBe(true);
});
