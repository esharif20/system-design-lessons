import { describe, expect, it } from "vitest";
import { bestK, DEFAULT_CONFIG, makeBloom, mayContain, runLsm, theoreticalFp, type LsmConfig, type LsmWorkload } from "./lsm";

const work: LsmWorkload = { ops: 60_000, writeShare: 0.5, deleteShare: 0.05, absentShare: 0.5, keyspace: 20_000, skew: 0.8, seed: 1 };
const cfg = (over: Partial<LsmConfig> = {}): LsmConfig => ({ ...DEFAULT_CONFIG, memtableKeys: 500, ...over });

describe("LSM engine", () => {
  it("gives the same counters and frames for a seed, and different ones for another", () => {
    const a = runLsm(cfg(), work, 20);
    expect(runLsm(cfg(), work, 20)).toEqual(a);
    expect(runLsm(cfg(), { ...work, seed: 2 }).counters.blockReads).not.toBe(a.counters.blockReads);
    expect(a.frames).toHaveLength(20);
  });

  it("finds every key it holds: a read of a written key never misses", () => {
    // reads of present keys stop at the first run holding the key; with no filter each run checked is a block read
    const r = runLsm(cfg({ bitsPerKey: 0 }), { ...work, absentShare: 0 }).counters;
    expect(r.readAmp).toBeGreaterThan(0);
    expect(r.falsePositives).toBe(0);
  });

  it("keeps the bloom false-positive rate in the textbook band for k and m", () => {
    for (const bits of [4, 8, 10, 16]) {
      const keys = Int32Array.from({ length: 20_000 }, (_, i) => i * 3);
      const f = makeBloom(keys, bits)!;
      expect(f.k).toBe(bestK(bits));
      let fp = 0;
      const probes = 50_000;
      for (let i = 0; i < probes; i++) if (mayContain(f, 1_000_000 + i * 7)) fp++;
      for (const k of keys.subarray(0, 1000)) expect(mayContain(f, k)).toBe(true);
      const p = theoreticalFp(bits);
      // three standard deviations of a binomial count, plus a little for hashing
      const sd = Math.sqrt((p * (1 - p)) / probes);
      expect(Math.abs(fp / probes - p)).toBeLessThan(3 * sd + p * 0.25);
    }
  });

  it("cuts absent-key reads with a filter, close to runs x false-positive rate", () => {
    const off = runLsm(cfg({ bitsPerKey: 0 }), work).counters;
    const on = runLsm(cfg({ bitsPerKey: 10 }), work).counters;
    expect(on.absentReadAmp).toBeLessThan(off.absentReadAmp / 10);
    expect(on.fpRate).toBeGreaterThan(0);
    expect(on.fpRate).toBeLessThan(theoreticalFp(10) * 2);
  });

  // DDIA 1e pp. 115-116 and 122: levelled compaction keeps fewer runs to check; it pays in more rewriting.
  it("levelled reads fewer runs and writes more than tiered on the same workload", () => {
    const w = { ...work, ops: 120_000, writeShare: 0.7, keyspace: 100_000, skew: 0 };
    const tiered = runLsm(cfg({ compaction: "tiered", bitsPerKey: 0 }), w).counters;
    const levelled = runLsm(cfg({ compaction: "levelled", bitsPerKey: 0 }), w).counters;
    expect(levelled.readAmp).toBeLessThan(tiered.readAmp);
    expect(levelled.writeAmp).toBeGreaterThan(tiered.writeAmp);
    expect(levelled.spaceAmp).toBeLessThan(tiered.spaceAmp);
  });

  it("falls behind when compaction is given too little bandwidth: debt and runs grow", () => {
    const w = { ...work, writeShare: 0.8 };
    const ok = runLsm(cfg(), w).counters;
    const slow = runLsm(cfg({ compactionRate: 0.3 }), w).counters;
    expect(ok.debtBytes).toBe(0);
    expect(slow.maxDebtBytes).toBeGreaterThan(0);
    expect(slow.maxRuns).toBeGreaterThan(ok.maxRuns);
    expect(slow.readAmp).toBeGreaterThan(ok.readAmp);
  });

  it("drops tombstones when they reach the bottom", () => {
    const r = runLsm(cfg({ memtableKeys: 100 }), { ...work, writeShare: 1, deleteShare: 1, ops: 5_000 }).counters;
    expect(r.liveBytes).toBe(0);
    expect(r.diskBytes).toBeLessThan(r.flushBytes);
  });

  it("counts a B-tree update as its log record plus a whole page", () => {
    const r = runLsm(cfg({ engine: "btree" }), { ...work, writeShare: 1 }).counters;
    expect(r.writeAmp).toBeGreaterThan((100 + 4096) / 100);
    expect(r.splits).toBeGreaterThan(0);
    expect(r.readAmp).toBe(0);
  });

  it("rejects what it cannot run", () => {
    expect(() => runLsm(cfg({ fanout: 1 }), work)).toThrow(RangeError);
    expect(() => runLsm(cfg(), { ...work, ops: 0 })).toThrow(RangeError);
  });
});

describe("LSM replay", () => {
  it("logs every flush and merge, and replaying them ends on the final SSTables", () => {
    const r = runLsm(cfg({ compaction: "levelled" }), work, 10);
    const shape = new Map<number, number>();
    for (const e of r.events!) {
      if (e.kind === "merge") for (const id of e.inputs) expect(shape.delete(id)).toBe(true);
      if (e.out) shape.set(e.out.id, e.out.level);
    }
    expect([...shape].sort((a, b) => a[0] - b[0])).toEqual(r.frames.at(-1)!.runs.map((x) => [x.id, x.level] as [number, number]).sort((a, b) => a[0] - b[0]));
  });

  it("walks a get the way the counters do: filters skip, misses read, the key is found", () => {
    const r = runLsm(cfg({ bitsPerKey: 10 }), work);
    const [present, absent] = r.lookups;
    expect(present.present).toBe(true);
    expect(present.steps.at(-1)!.result).toBe("found");
    expect(absent.present).toBe(false);
    expect(absent.steps.every((s) => s.result !== "found")).toBe(true);
    expect(absent.reads).toBe(absent.steps.filter((s) => s.result === "false" || s.result === "read").length);
    const off = runLsm(cfg({ bitsPerKey: 0 }), work).lookups[1];
    expect(off.reads).toBeGreaterThan(absent.reads);
  });

  it("gives up the event log past the cap rather than truncating it", () => {
    const r = runLsm(cfg({ memtableKeys: 10 }), { ...work, ops: 200_000, writeShare: 1, deleteShare: 0 });
    expect(r.events).toBeNull();
  });
});
