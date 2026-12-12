import { describe, expect, it } from "vitest";
import { arrivals, flatOut, openLoop, summary, whyNotNow } from "../../scripts/calibrate/stats.mjs";
import { takeCql, takePg, takeResp } from "../../scripts/calibrate/clients.mjs";
import { crc32c, recordBatch, takeHttp, takeMem, takeMyResult, takeProduced } from "../../scripts/calibrate/protocols.mjs";
import { allProfiles } from "@/src/sim/catalogue";
import { mmcResponseQuantile } from "@/src/sim/queueing";
import { compare, markdown, MEASURABLE, predict, usable, type Phase, type Raw } from "./calibration";
import { isMeasured, Measured, PUBLISHED_ONLY } from "./measured";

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
    expect(m.rows[0]).toEqual({ part: "service", component: "Redis", profile: "cache/redis", metric: "GET (processor time)", unit: "ms", simulated: 0.01, range: { low: 0.005, high: 0.05 }, measured: 0.001 });
    expect(m.rows.filter((r) => r.part === "queueing")).toHaveLength(4); // the unfinished step is left out
  });

  it("says in words what misses its range and which step was dropped", () => {
    const md = markdown(raw, compare(raw));
    expect(md).toContain("- Redis, GET (processor time): measured 0.001 ms, range 0.005–0.05 ms. The typical value is 10 times what was measured.");
    expect(md).not.toContain("- Redis, SET");
    expect(md).toMatch(/Left out.*5,000 a second/);
    expect(md).not.toContain("dry run");
  });

  it("puts every product in the catalogue on one side: measured here, or published figures only", () => {
    const real = allProfiles().filter((p) => p.type !== "client" && p.type !== "worker" && p.id !== "generic").map((p) => `${p.type}/${p.id}`);
    expect([...MEASURABLE, ...Object.keys(PUBLISHED_ONLY)].sort()).toEqual(real.sort());
    const m = compare(raw);
    expect(isMeasured(m, { type: "cache", id: "redis" })).toBe(true);
    expect(isMeasured(m, { type: "object_store", id: "s3" })).toBe(false);
    const go = compare({ ...raw, engines: [{ engine: "go", ops: [{ op: "read", insideMs: 0.1, ...phase(200, 0.3) }], noop: phase(200, 0.1) }] });
    expect(isMeasured(go, { type: "worker", id: "go" })).toBe(true);
    expect(isMeasured(null, { type: "cache", id: "redis" })).toBe(false);
  });

  it("sets what one Kafka partition took beside what the simulator gives it", () => {
    const kafka: Raw = { ...raw, engines: [{ engine: "kafka", ops: [], noop: phase(200, 0.1), appends: [{ conns: 1, perRequest: 1, perSecond: 900 }, { conns: 8, perRequest: 1, perSecond: 5000 }, { conns: 8, perRequest: 100, perSecond: 200_000 }] }] };
    const m = Measured.parse(compare(kafka));
    expect(m.rows).toEqual([{ part: "rate", component: "Kafka", metric: "messages one partition takes, 8 senders", unit: "a second", simulated: 4000, measured: 5000 }]);
    expect(markdown(kafka, m)).toContain("a partition 4,000 messages a second; with the same number in flight, this one took 5,000.");
    expect(markdown(kafka, m)).toContain("| 8 | 100 | 200,000 |");
  });

  it("names an engine that would not run", () => {
    expect(markdown({ ...raw, failed: [{ engine: "kong", why: "no disk" }] }, compare(raw))).toContain("Not measured, because it would not run: kong (no disk).");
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

  it("counts only what finishes after the warm-up when sending flat out", async () => {
    let t = 0;
    const r = await flatOut({ conns: [{}], warmMs: 100, ms: 1000, now: () => t, send: async () => { t += 10; } });
    expect(r.perSecond).toBe(100);
  });

  it("will not start a full run on a busy machine", () => {
    expect(whyNotNow([], 1.2)).toBeNull();
    expect(whyNotNow([], 27.6)).toMatch(/load average is 27.6/);
    expect(whyNotNow(["shop-db"], 1)).toMatch(/shop-db/);
  });

  it("reads MySQL, Memcached, Kafka and HTTP replies whole or not at all", () => {
    const my = (...p: number[]) => Buffer.from([p.length, 0, 0, 1, ...p]);
    const eof = my(0xfe, 0, 0, 2, 0);
    const rows = Buffer.concat([my(1), my(3, 1), eof, my(0, 0, 1, 65), eof]);
    expect(takeMyResult(my(0, 1, 0, 2, 0, 0, 0))).toBe(11);
    expect(takeMyResult(rows)).toBe(rows.length);
    expect(takeMyResult(rows.subarray(0, rows.length - 9))).toBe(0);
    expect(() => takeMyResult(Buffer.concat([Buffer.from([11, 0, 0, 1, 0xff, 1, 4]), Buffer.from("#42000no")]))).toThrow("no");

    expect(takeMem(Buffer.from("STORED\r\n"))).toBe(8);
    expect(takeMem(Buffer.from("VALUE k 0 2\r\nab\r\n"))).toBe(0);
    expect(takeMem(Buffer.from("VALUE k 0 2\r\nab\r\nEND\r\n"))).toBe(22);
    expect(() => takeMem(Buffer.from("ERROR\r\n"))).toThrow("ERROR");

    // CRC-32C's published check value, then a batch whose checksum covers everything after it.
    expect(crc32c(Buffer.from("123456789"))).toBe(0xe3069283);
    const batch = recordBatch(Buffer.from("hi"), 1);
    expect(batch.readInt32BE(8)).toBe(batch.length - 12);
    expect(batch.readUInt32BE(17)).toBe(crc32c(batch.subarray(21)));
    const three = recordBatch(Buffer.from("hi"), 1, 3);
    expect([three.readInt32BE(23), three.readInt32BE(57)]).toEqual([2, 3]); // the last offset, and the count
    const produced = (code: number) => { const b = Buffer.alloc(49); b.writeInt32BE(45, 0); b.writeInt32BE(1, 8); b.writeInt16BE(1, 12); b[14] = 97; b.writeInt16BE(code, 23); return b; };
    expect(takeProduced(produced(0))).toBe(49);
    expect(() => takeProduced(produced(3))).toThrow("Kafka error 3");

    const ok = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}";
    expect(takeHttp(Buffer.from(ok))).toBe(ok.length);
    expect(takeHttp(Buffer.from(ok.slice(0, -1)))).toBe(0);
    const chunked = "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n0\r\n\r\n";
    expect(takeHttp(Buffer.from(chunked))).toBe(chunked.length);
    expect(takeHttp(Buffer.from(chunked.slice(0, -4)))).toBe(0);
    expect(() => takeHttp(Buffer.from("HTTP/1.1 500 No\r\nContent-Length: 0\r\n\r\n"))).toThrow("HTTP 500");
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
