import { describe, expect, it } from "vitest";
import { assign, FREE_SCENE, HOT_KEY, partitionOf, QUEUE_CHALLENGES, REBALANCE_MS, runQueue, RUN_SECONDS, type QueueSettings } from "./queue";

const base: QueueSettings = { partitions: 6, consumers: 2, rate: 200, processMs: 8, assignor: "range", hot: false, dlq: false, backlog: 0 };
const run = (s: Partial<QueueSettings> = {}, events: Parameters<typeof runQueue>[1] = [], seconds = 30) => runQueue({ ...base, ...s }, events, 1, seconds);

describe("assignment", () => {
  it("gives each partition one consumer, by range or round robin, and leaves extras idle", () => {
    expect(assign(5, [0, 1], "range")).toEqual([0, 0, 0, 1, 1]);
    expect(assign(5, [0, 1], "roundrobin")).toEqual([0, 1, 0, 1, 0]);
    expect(assign(2, [0, 1, 2], "range")).toEqual([0, 1]);
    expect(assign(2, [], "range")).toEqual([-1, -1]);
  });
});

describe("runQueue", () => {
  it("is the same run for the same seed, and a different one for another", () => {
    const a = runQueue({ ...base, hot: true }, [{ at: 4, kind: "kill" }], 5, 15);
    expect(runQueue({ ...base, hot: true }, [{ at: 4, kind: "kill" }], 5, 15)).toEqual(a);
    expect(runQueue({ ...base, hot: true }, [{ at: 4, kind: "kill" }], 6, 15).samples.at(-1)!.ends).not.toEqual(a.samples.at(-1)!.ends);
  });

  it("an event never changes what happened before it", () => {
    const a = run();
    const b = run({}, [{ at: 12, kind: "kill" }]);
    expect(b.samples.slice(0, 110)).toEqual(a.samples.slice(0, 110));
  });

  it("keeps up with enough consumers and falls behind with too few", () => {
    expect(run().totalLag).toBeLessThanOrEqual(base.rate);
    expect(run().duplicates).toBe(0);
    expect(run({ consumers: 1 }).totalLag).toBeGreaterThan(1000);
  });

  it("gives no speed-up from more consumers than partitions", () => {
    const full = run({ consumers: 6, rate: 900 });
    const extra = run({ consumers: 10, rate: 900 });
    expect(extra.processed).toBe(full.processed);
    expect(extra.totalLag).toBe(full.totalLag);
    expect(extra.idle).toBe(4);
    expect(full.processed).toBeGreaterThan(run({ consumers: 3, rate: 900 }).processed);
  });

  it("pauses the group to rebalance after a kill and redelivers what was not committed", () => {
    const r = run({ consumers: 3 }, [{ at: 10.3, kind: "kill" }]);
    expect(r.rebalances).toBe(1);
    expect(r.pausedMs).toBe(REBALANCE_MS);
    expect(r.duplicates).toBeGreaterThan(0);
    const during = r.samples.find((s) => s.rebalancing)!;
    expect(during.t).toBeGreaterThanOrEqual(11.8);
    expect(r.samples.at(-1)!.consumers.map((c) => c.id)).toEqual([1, 2]);
    expect(r.samples.find((s) => s.t === 12.6)!.throughput).toBeLessThan(100);
  });

  it("an added consumer rebalances without redelivery and drains the lag", () => {
    const r = run({ consumers: 1 }, [{ at: 10, kind: "add" }], 60);
    expect(r.rebalances).toBe(1);
    expect(r.duplicates).toBe(0);
    expect(r.totalLag).toBeLessThanOrEqual(base.rate);
  });

  it("a hot key makes one partition lag while the others stay clear", () => {
    const r = run({ partitions: 4, hot: true }, [], 30);
    const hotPartition = partitionOf(HOT_KEY, 4);
    expect(r.lag[hotPartition]).toBeGreaterThan(500);
    for (const [i, lag] of r.lag.entries()) if (i !== hotPartition) expect(lag).toBeLessThan(100);
  });

  it("a poison message blocks its partition until the dead-letter queue is on", () => {
    const poison = { at: 5, kind: "poison", partition: 1 } as const;
    const blocked = run({ partitions: 3, consumers: 3, rate: 90, processMs: 10 }, [poison]);
    expect(blocked.dlq).toBe(0);
    expect(blocked.lag[1]).toBeGreaterThan(500);
    expect(blocked.lag[0]).toBeLessThan(50);
    expect(blocked.samples.at(-1)!.stuck).toEqual([false, true, false]);
    const cleared = run({ partitions: 3, consumers: 3, rate: 90, processMs: 10 }, [poison, { at: 15, kind: "dlq", on: true }]);
    expect(cleared.dlq).toBe(1);
    expect(cleared.totalLag).toBeLessThanOrEqual(90);
    expect(cleared.samples.at(-1)!.stuck).toEqual([false, false, false]);
  });
});

describe("challenges", () => {
  const [drain, hotkey, poison] = QUEUE_CHALLENGES;
  const play = (c: (typeof QUEUE_CHALLENGES)[number], s: Partial<QueueSettings> = {}, events = c.events) => runQueue({ ...c.settings, ...s }, events, c.seed, RUN_SECONDS);

  it("drains only with one consumer a partition", () => {
    for (const consumers of [2, 3, 4, 5]) expect(drain.solved(play(drain, { consumers }))).toBeNull();
    expect(drain.solved(play(drain, { consumers: 6 }))).toContain("Drained");
    expect(drain.solved(play(drain, { consumers: 12 }))).toBeNull();
    expect(play(drain, { consumers: 12 }).drainedAt).toBe(play(drain, { consumers: 6 }).drainedAt);
  });

  it("a hot key is not fixed by consumers, only by splitting the key", () => {
    expect(hotkey.solved(play(hotkey))).toBeNull();
    expect(hotkey.solved(play(hotkey, { consumers: 8 }))).toBeNull();
    expect(hotkey.solved(play(hotkey, {}, [{ at: 20, kind: "hot", on: false }]))).toContain("Keeping up");
  });

  it("the poison message needs the dead-letter queue", () => {
    expect(poison.solved(play(poison))).toBeNull();
    expect(poison.solved(play(poison, { dlq: true }))).toContain("dead-letter");
  });

  it("free play keeps up as its guess says", () => {
    expect(runQueue(FREE_SCENE.settings, [], FREE_SCENE.seed, RUN_SECONDS).totalLag).toBeLessThanOrEqual(FREE_SCENE.settings.rate);
  });
});
