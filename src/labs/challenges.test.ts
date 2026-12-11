import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POLICIES, traceCache, type CacheInput } from "./cache";
import { CACHE_CHALLENGES, PG_CHALLENGES, type CacheOutcome } from "./challenges";
import { labInput } from "./measured";
import { explain, setIndexes, setupTable } from "./pg";

const outcome = (id: string, over: Partial<CacheInput>): CacheOutcome => {
  const c = CACHE_CHALLENGES.find((x) => x.id === id)!;
  const input = labInput(c.traffic, null, 1, over);
  const run = (i: CacheInput) => traceCache(i, 0).result;
  return { input, result: run(input), others: POLICIES.filter((p) => p !== input.policy).map((p) => ({ input: { ...input, policy: p }, result: run({ ...input, policy: p }) })) };
};
const check = (id: string, over: Partial<CacheInput>) => CACHE_CHALLENGES.find((x) => x.id === id)!.passed(outcome(id, over));

describe("cache challenges", () => {
  it("size for 80%: a tenth of the keys falls short, a fifth gets there", () => {
    expect(check("size-for-80", { capacity: 10_000, policy: "lru" })).toBe(false);
    expect(check("size-for-80", { capacity: 20_000, policy: "lru" })).toBe(true);
    expect(check("size-for-80", { capacity: 20_000, policy: "lfu" })).toBe(false);
  });

  it("when LFU loses: LRU wins on shifting traffic, and the challenge starts on LFU", () => {
    expect(check("when-lfu-loses", { capacity: 10_000, policy: "lru" })).toBe(true);
    expect(check("when-lfu-loses", { capacity: 10_000, policy: "lfu" })).toBe(false);
    expect(CACHE_CHALLENGES.find((c) => c.id === "when-lfu-loses")!.initial).toEqual({ policy: "lfu" });
  });

  it("no favourites: about half the keys for half the reads", () => {
    expect(check("no-favourites", { capacity: 40_000 })).toBe(false);
    expect(check("no-favourites", { capacity: 52_000 })).toBe(true);
  });

  it("says what was found in plain words", () => {
    const c = CACHE_CHALLENGES[0];
    expect(c.done(outcome(c.id, { capacity: 20_000 }))).toMatch(/^20,000 keys, 20% of the keyspace, gets 8\d%/);
  });
});

describe("Postgres challenges", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await PGlite.create();
  }, 30_000);
  afterAll(() => db.close());

  // Each challenge fails with no index or with its decoy, and passes with its last candidate.
  it.each(PG_CHALLENGES.map((c) => [c.id, c] as const))("%s", async (_, c) => {
    await setupTable(db, c.lab.table, c.lab.rows);
    const run = async (indexes: string[]) => {
      await setIndexes(db, c.lab.table, indexes);
      return explain(db, c.lab.query);
    };
    expect(c.passed(await run([]))).toBe(false);
    for (const decoy of c.lab.indexes.slice(0, -1)) expect(c.passed(await run([decoy]))).toBe(false);
    const good = await run([c.lab.indexes.at(-1)!]);
    expect(c.passed(good)).toBe(true);
    expect(c.done(good).length).toBeGreaterThan(20);
  }, 30_000);
});
