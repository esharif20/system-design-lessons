import { TestCase, type SimResult } from "@/src/contracts";
import { describe, expect, it } from "vitest";
import { askedFor, bigMiss, histogram, loadPredictions, median, ms, msToSlider, opOf, predictionOp, PREDICTIONS_KEPT, probeReport, savePrediction, sliderToMs, structureStars, submittablePredictions, worstP99, type LocalPrediction } from "./runs";
import { parseChunk, readReview, toolChip } from "./reviewStream";
import { createSimClient } from "./simClient";
import { gateCase, mmc } from "@/src/sim/__fixtures__/graphs";

describe("histogram", () => {
  it("bins every value and keeps extra markers inside the range", () => {
    const h = histogram([1, 2, 3, 4, 5, 6, 7, 8], 4, [20]);
    expect(h.counts.reduce((a, b) => a + b, 0)).toBe(8);
    expect(h.edges.at(0)).toBe(1);
    expect(h.edges.at(-1)).toBe(20);
  });
  it("handles equal and empty data", () => {
    expect(histogram([5, 5, 5], 3).counts.reduce((a, b) => a + b, 0)).toBe(3);
    expect(histogram([]).counts).toEqual([0]);
  });
  it("picks the slowest operation's p99 and formats it", () => {
    const w = worstP99({ "read.p99Ms": [10, 12], "write.p99Ms": [40, 50], monthlyCostUsd: [1] });
    expect(w?.key).toBe("write.p99Ms");
    expect(opOf("home_timeline.p99Ms")).toBe("home timeline");
    expect(median([3, 1, 2])).toBe(2);
    expect(ms(1800)).toBe("1.8 s");
    expect(ms(230.3)).toBe("230 ms");
  });
});

describe("structureStars", () => {
  const code = { estimates: [{ id: "a", pass: true }, { id: "b", pass: true }], invariantsPassed: 2, invariantsTotal: 2, factsAsked: 2, factsThatMatter: 2 };
  it("gives three stars for full marks and a gold star for beating the best reference", () => {
    expect(structureStars(code).gold).toBe(false);
    expect(structureStars(code).stars).toBe(3);
    expect(structureStars({ ...code, references: [{ id: "best", youBeatShare: 0.8 }, { id: "worst", youBeatShare: 1 }] }, "best").gold).toBe(true);
    expect(structureStars({ ...code, references: [{ id: "best", youBeatShare: 0.3 }] }, "best").gold).toBe(false);
  });
  it("gives no gold star to a design that fails a check, however fast its p99", () => {
    const fast = { ...code, references: [{ id: "best", youBeatShare: 1 }] };
    expect(structureStars({ ...fast, invariantsPassed: 0, invariantsTotal: 4 }, "best").gold).toBe(false);
    expect(structureStars({ ...fast, invariantsPassed: 3, invariantsTotal: 4 }, "best").gold).toBe(false);
    expect(structureStars({ ...fast, invariantsPassed: 4, invariantsTotal: 4 }, "best").gold).toBe(true);
  });
  it("scales down", () => {
    expect(structureStars({ ...code, estimates: [{ id: "a", pass: false }, { id: "b", pass: false }], invariantsPassed: 0, factsAsked: 0 }).stars).toBe(0);
  });
});

describe("review stream", () => {
  it("parses the chunks the chat uses and ignores the rest", () => {
    expect(parseChunk('data: {"type":"text-delta","id":"1","delta":"Hi"}')).toEqual({ type: "text", delta: "Hi" });
    expect(parseChunk('data: {"type":"start"}')).toBeNull();
    expect(parseChunk("data: [DONE]")).toBeNull();
    expect(parseChunk("data: {oops")).toBeNull();
  });
  it("reads a split stream in order", async () => {
    const lines = ['data: {"type":"tool-input-available","toolCallId":"t","toolName":"run_simulation","input":{"rpsMultiplier":10}}\n', 'data: {"type":"tool-output-available","toolCallId":"t","output":{"ops":{"r":{"p99Ms":1800}}}}\n', 'data: {"type":"text-delta","delta":"Why?"}\n'].join("\n");
    const enc = new TextEncoder().encode(lines);
    const res = new Response(new ReadableStream({ start(c) { c.enqueue(enc.slice(0, 50)); c.enqueue(enc.slice(50)); c.close(); } }));
    const out = [];
    for await (const e of readReview(res)) out.push(e);
    expect(out.map((e) => e.type)).toEqual(["tool", "tool_result", "text"]);
  });
  it("words tool chips", () => {
    expect(toolChip("run_simulation", { rpsMultiplier: 10 }, { ops: { r: { p99Ms: 1800 } } })).toBe("ran your design at 10x traffic -> p99 1.8 s");
    expect(toolChip("read_canvas", {})).toBe("read your design");
  });
});

describe("sim client", () => {
  it("runs on the main thread without a Worker and reports errors", async () => {
    const c = createSimClient();
    const r = await c.run<SimResult>({ kind: "analyse", graph: mmc(1, 10), testCase: gateCase() });
    expect(r.method).toBe("analytical");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await expect(c.run({ kind: "analyse", graph: { version: 2 } as any, testCase: gateCase() })).rejects.toThrow();
  });
});

describe("probeReport", () => {
  const op = (p99Ms: number, errorRate: number) => ({ count: 1, meanMs: 1, p50Ms: 1, p95Ms: 1, p99Ms, throughputRps: 1, errorRate, histogram: { binEdgesMs: [0, 1], counts: [1] } });
  const res = (p99: number, err: number, db: number, cache: number, pass: boolean): SimResult => ({
    version: 1, method: "monte_carlo", graphHash: "h", testCaseId: "t", seed: 1, monthlyCostUsd: 1, warnings: [],
    ops: { read: op(p99, err), write: op(p99 / 2, 0) },
    nodes: [{ id: "db", utilisation: db, throughputRps: 1, bottleneck: false }, { id: "cache", utilisation: cache, throughputRps: 1, bottleneck: false }],
    invariants: [{ id: "p99", pass, actual: p99, threshold: 150, label: "p99 below 150 ms" }, { id: "errors", pass: true, actual: err, threshold: 0.01, label: "errors" }],
  });
  const names = (id: string) => ({ db: "Database", cache: "Cache" })[id] ?? id;

  it("tells what moved, in the numbers", () => {
    const r = probeReport(res(30, 0, 0.4, 0.5, true), res(2100, 0, 1, 0.5, false), names);
    expect(r.line).toBe("Database went from 40% to 100% busy and p99 rose from 30 ms to 2.1 s.");
    expect(r.before.busiest).toEqual({ id: "cache", utilisation: 0.5 });
    expect(r.after.busiest).toEqual({ id: "db", utilisation: 1 });
    expect(r.flips).toEqual([{ id: "p99", label: "p99 below 150 ms", now: false }]);
  });

  it("leads with errors and says when p99 held", () => {
    const r = probeReport(res(19, 0, 0.01, 0.33, true), res(19.5, 0.6, 0.01, 0.13, true), names);
    expect(r.line).toBe("The error rate rose from 0% to 60%, Cache went from 33% to 13% busy and p99 held near 20 ms.");
    expect(r.flips).toEqual([]);
  });

  it("never calls a node the probe took down busiest, and says it was down", () => {
    const r = probeReport(res(19, 0, 0.01, 0.33, true), res(19.5, 0.6, 0.05, 0.13, true), names, ["cache"]);
    expect(r.after.busiest).toEqual({ id: "db", utilisation: 0.05 });
    expect(r.line).toBe("With Cache down, the error rate rose from 0% to 60% and p99 held near 20 ms.");
    expect(r.down).toEqual(["cache"]);
  });
});

describe("predictions (GH-58)", () => {
  const tc = TestCase.parse({ id: "t", label: "T", load: { rps: 1, durationS: 1, operations: [{ name: "write", share: 0.2, kind: "write" }, { name: "read", share: 0.8, kind: "read" }] }, invariants: [{ id: "e", kind: "error_rate_below", max: 0.1 }], seed: 1 });
  const p = (over: Partial<LocalPrediction> = {}): LocalPrediction => ({ graphHash: "h", testCaseId: "t", at: "a", skipped: false, op: "read", guess: { nodeId: "db", p99Ms: 100 }, actual: { nodeId: "db", p99Ms: 100 }, ...over });
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

  it("guesses the judged operation, else the most common one", () => {
    expect(predictionOp(tc)).toBe("read");
    expect(predictionOp({ ...tc, invariants: [{ id: "p", kind: "p99_below", op: "write", ms: 5 }] })).toBe("write");
  });

  it("maps the slider to 1 ms .. 10 s on a log scale and back", () => {
    expect(sliderToMs(0)).toBe(1);
    expect(sliderToMs(0.5)).toBe(100);
    expect(sliderToMs(1)).toBe(10_000);
    expect(msToSlider(1000)).toBeCloseTo(0.75);
  });

  it("calls a wrong node or a p99 beyond 3x either way a big miss, and never a skip", () => {
    expect(bigMiss(p())).toBe(false);
    expect(bigMiss(p({ actual: { nodeId: "app", p99Ms: 100 } }))).toBe(true);
    expect(bigMiss(p({ actual: { nodeId: "db", p99Ms: 301 } }))).toBe(true);
    expect(bigMiss(p({ actual: { nodeId: "db", p99Ms: 33 } }))).toBe(true);
    expect(bigMiss(p({ actual: { nodeId: "db", p99Ms: 290 } }))).toBe(false);
    expect(bigMiss(p({ skipped: true, guess: undefined }))).toBe(false);
  });

  it("keeps guesses locally, replaces by time, caps the list and sends no free text", () => {
    const store = mem();
    for (let i = 0; i < 45; i++) savePrediction(store, "s", p({ at: String(i) }));
    savePrediction(store, "s", p({ at: "44", why: "I forgot the cache misses." }));
    const all = loadPredictions(store, "s");
    expect(all).toHaveLength(PREDICTIONS_KEPT);
    expect(all.at(-1)!.why).toBe("I forgot the cache misses.");
    expect(JSON.stringify(submittablePredictions(all))).not.toContain("forgot");
    expect(askedFor(all, "h")).toBe(true);
    expect(askedFor([p({ probeId: "x" })], "h")).toBe(false);
    expect(loadPredictions({ getItem: () => "{oops" }, "s")).toEqual([]);
  });
});
