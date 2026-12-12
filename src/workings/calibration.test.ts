import { describe, expect, it } from "vitest";
import { arrivals, openLoop, summary } from "../../scripts/calibrate/stats.mjs";
import { takeCql, takePg, takeResp } from "../../scripts/calibrate/clients.mjs";
import { mmcResponseQuantile } from "@/src/sim/queueing";
import { compare, markdown, predict, usable, type Phase, type Raw } from "./calibration";
import { Measured } from "./measured";

const s = (v: number) => ({ n: 100, mean: v, p50: v, p99: v * 3, cv: 1 });
const phase = (rate: number, ms: number, over: Partial<Phase> = {}): Phase => ({ rate, seconds: 20, warmS: 5, conns: 4, latency: s(ms), held: s(ms), late: s(0.001), unfinished: 0, ...over });
const raw: Raw = {
  dry: false, measuredOn: "12 December 2026", machine: "a laptop", docker: "29", images: { redis: "redis:8" },
  engines: [
    { engine: "redis", ops: [{ op: "read", insideMs: 0.001, ...phase(200, 0.1) }, { op: "write", insideMs: 0.012, ...phase(200, 0.1) }], noop: phase(200, 0.09) },
    { engine: "postgres", ops: [{ op: "read", insideMs: 0.4, ...phase(200, 0.5) }], noop: phase(200, 0.1), knee: { serviceMs: 1, conns: 4, steps: [phase(400, 0.8), phase(3000, 1.5), phase(5000, 900, { unfinished: 3 })] } },
  ],
};

describe("the comparison", () => {
  it("fits the page's schema, and puts the catalogue and the simulator beside what was measured", () => {
    const m = Measured.parse(compare(raw));
    expect(m.rows[0]).toEqual({ part: "service", component: "Redis", metric: "GET (mean)", unit: "ms", simulated: 0.01, range: { low: 0.005, high: 0.05 }, measured: 0.001 });
    expect(m.rows.filter((r) => r.part === "queueing")).toHaveLength(4); // the unfinished step is left out
  });

  it("says in words what misses its range and which step was dropped", () => {
    const md = markdown(raw, compare(raw));
    expect(md).toContain("- Redis, GET (mean): measured 0.001 ms, range 0.005–0.05 ms. The typical value is 10 times what was measured.");
    expect(md).not.toContain("- Redis, SET");
    expect(md).toMatch(/Left out.*5,000 a second/);
    expect(md).not.toContain("dry run");
  });

  it("predicts one box as queueing theory does, and a growing line past saturation", () => {
    const at80 = predict(10, 4, { rate: 320, seconds: 200, warmS: 20 });
    expect(Math.abs(at80.p99Ms / mmcResponseQuantile(320, 10, 4, 0.99) - 1)).toBeLessThan(0.1);
    const over = (seconds: number) => predict(10, 4, { rate: 600, seconds, warmS: 1 }).p50Ms;
    expect(over(20)).toBeGreaterThan(1.6 * over(10));
  });

  it("rejects a step where the generator itself was the slow part", () => {
    expect(usable(phase(100, 1))).toBe(true);
    expect(usable(phase(100, 1, { late: s(1) }))).toBe(false);
  });
});

describe("the load generator", () => {
  it("draws Poisson arrivals at the rate asked for, the same for a seed", () => {
    const a = arrivals(1000, 20, 1);
    expect(Math.abs(a.length / 20_000 - 1)).toBeLessThan(0.03);
    expect(Array.from(arrivals(1000, 20, 1))).toEqual(Array.from(a));
    expect(summary(Array.from(a.slice(1), (t, i) => t - a[i])).cv).toBeCloseTo(1, 1);
  });

  it("keeps sending while replies are slow, and counts the wait in line", async () => {
    // Due every 2 ms, on one connection that takes 10 ms: the line grows by 8 ms a request.
    const due = Float64Array.from({ length: 10 }, (_, i) => i * 2);
    const r = await openLoop({ due, warmMs: 0, conns: [{}], send: () => new Promise((ok) => setTimeout(ok, 10)) });
    expect(r.unfinished).toBe(0);
    expect(r.held.p50).toBeLessThan(20);
    expect(r.latency.p99).toBeGreaterThan(70);
  });

  it("counts failures without losing the connection, and leaves the warm-up out", async () => {
    let n = 0;
    const r = await openLoop({ due: Float64Array.from([0, 1, 2, 3]), warmMs: 2, conns: [{}], send: () => (n++ === 2 ? Promise.reject(new Error("no")) : Promise.resolve()) });
    expect(r).toMatchObject({ errors: 1, firstError: "no", latency: { n: 1 } });
  });

  it("knows when each protocol's reply is whole", () => {
    expect(takeResp(Buffer.from("$3\r\nab"))).toBe(0);
    expect(takeResp(Buffer.from("$3\r\nabc\r\n"))).toBe(9);
    expect(takeResp(Buffer.from("$-1\r\n"))).toBe(5);
    expect(() => takeResp(Buffer.from("-ERR bad\r\n"))).toThrow("ERR bad");
    const ready = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);
    expect(takePg(Buffer.concat([Buffer.from([0x32, 0, 0, 0, 4]), ready]))).toBe(11);
    expect(takePg(Buffer.from([0x32, 0, 0, 0, 4]))).toBe(0);
    expect(() => takePg(Buffer.concat([Buffer.from([0x45, 0, 0, 0, 11]), Buffer.from("Mnope\0\0"), ready]))).toThrow("nope");
    expect(takeCql(Buffer.from([0x84, 0, 0, 0, 2, 0, 0, 0, 1]))).toBe(0);
    expect(takeCql(Buffer.from([0x84, 0, 0, 0, 2, 0, 0, 0, 0]))).toBe(9);
  });
});
