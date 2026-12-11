import { Rating } from "ts-fsrs";
import { describe, expect, it } from "vitest";
import { applyAttempts, ratingFor, updateKnown } from "./mastery";
import { add, drop, EMPTY, mastery, read, write } from "./store";
import { ago, pickToday, variantValues, type TodayPattern, type TodayProblem } from "./today";
import type { AttemptInput, MasteryMap } from "./types";

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 12));
const attempt = (over: Partial<AttemptInput> = {}): AttemptInput => ({ id: `attempt-${Math.random()}`, itemKind: "problem", itemId: "x", patternIds: ["P1"], seed: 0, passed: true, ms: 1000, createdAt: at(1).toISOString(), ...over });

describe("mastery", () => {
  it("follows the knowledge-tracing update", () => {
    // 0.2 passed: 0.18 / (0.18 + 0.16), then 15% of the rest learned.
    const p = 0.18 / 0.34;
    expect(updateKnown(0.2, true)).toBeCloseTo(p + (1 - p) * 0.15, 10);
    expect(updateKnown(0.8, false)).toBeLessThan(0.8);
  });

  it("rates a first pass good, a pass after failing hard and a fail again", () => {
    expect(ratingFor(true, false)).toBe(Rating.Good);
    expect(ratingFor(true, true)).toBe(Rating.Hard);
    expect(ratingFor(false, true)).toBe(Rating.Again);
  });

  it("rates a pass after the third hint hard, and leaves lighter help and old attempts good", () => {
    expect(ratingFor(true, false, 2)).toBe(Rating.Good);
    expect(ratingFor(true, false, 3)).toBe(Rating.Hard);
    expect(ratingFor(true, false, 5)).toBe(Rating.Hard);
    expect(ratingFor(false, false, 5)).toBe(Rating.Again);
    // Attempts stored before GH-85 carry no hints.
    const old = applyAttempts({}, [attempt()]).P1;
    expect(applyAttempts({}, [attempt({ hints: 0 })]).P1.fsrs).toEqual(old.fsrs);
    expect(applyAttempts({}, [attempt({ hints: 3 })]).P1.fsrs.stability).toBeLessThan(old.fsrs.stability);
    expect(read({ getItem: () => JSON.stringify(add(EMPTY, attempt({ hints: 4 }), false)), setItem: () => {} }).anon[0].hints).toBe(4);
  });

  it("applies attempts oldest first and schedules a failure sooner than a pass", () => {
    const passed = applyAttempts({}, [attempt()]).P1;
    const failed = applyAttempts({}, [attempt({ passed: false })]).P1;
    expect(failed.dueAt < passed.dueAt).toBe(true);
    const both = applyAttempts({}, [attempt({ createdAt: at(3).toISOString() }), attempt({ passed: false })]).P1;
    expect(both.lastSeen).toBe(at(3).toISOString());
    expect(both.fsrs.reps).toBe(2);
  });

  it("counts a pass as a retry when the earlier failure is already saved", () => {
    const fresh = applyAttempts({}, [attempt()]).P1;
    const retried = applyAttempts({}, [attempt()], new Map([["x", true]])).P1;
    expect(retried.fsrs.stability).toBeLessThan(fresh.fsrs.stability);
  });
});

describe("pickToday", () => {
  const patterns: TodayPattern[] = [
    { id: "P1", title: "Load", needs: [] },
    { id: "P2", title: "Scale", needs: ["P1"] },
    { id: "P3", title: "Cache", needs: ["P1"] },
    { id: "P7", title: "Queues", needs: ["P2"] },
    { id: "P9", title: "Replication", needs: [] },
  ];
  const problems: TodayProblem[] = [
    { id: "load-a", title: "A", pattern: "P1" },
    { id: "load-b", title: "B", pattern: "P1" },
    { id: "cache", title: "C", pattern: "P3" },
    { id: "queue", title: "Q", pattern: "P7" },
  ];

  it("starts a newcomer on one pattern with no unmet prerequisite", () => {
    expect(pickToday(patterns, {}, problems, at(1))).toMatchObject([{ kind: "next", patternId: "P1", problemId: "load-a", seed: 0 }]);
  });

  it("lists what is due, moves to the next problem and variant, and adds the weakest ready pattern", () => {
    const m: MasteryMap = applyAttempts({}, [attempt()]);
    const items = pickToday(patterns, m, problems, at(20));
    expect(items[0]).toMatchObject({ kind: "due", patternId: "P1", problemId: "load-b", seed: 1, why: "you last practised this 19 days ago" });
    // P2 has no problems, so it locks nothing: P7 is as ready as P3, and roadmap order breaks the tie.
    expect(items[1]).toMatchObject({ kind: "next", patternId: "P3", why: "a new pattern you're ready for" });
  });

  it("holds back a pattern whose prerequisite is not yet known well enough", () => {
    const weak = applyAttempts({}, [attempt({ passed: false })]);
    expect(pickToday(patterns, weak, problems, at(1)).map((i) => i.patternId)).not.toContain("P3");
  });

  it("shows at most five", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `P${i + 1}`, title: "t", needs: [] }));
    const all = applyAttempts({}, [attempt({ patternIds: ["P1", "P2", "P3", "P4"] }), attempt({ patternIds: ["P5", "P6", "P7", "P8"] })]);
    const items = pickToday(many, all, many.map((p) => ({ id: `q${p.id}`, title: "t", pattern: p.id })), at(25));
    expect(items).toHaveLength(5);
    expect(items.at(-1)).toMatchObject({ kind: "next", patternId: "P9" });
  });

  it("says yesterday for last night", () => {
    expect(ago(new Date(2026, 11, 9, 23).toISOString(), new Date(2026, 11, 10, 1))).toBe("yesterday");
  });
});

describe("variant seeds", () => {
  const params = { rps: { label: "r", min: 900, max: 1100, default: 900, target: { kind: "rps" as const } } };
  it("is the problem as written at seed 0, and a repeatable value in range otherwise", () => {
    expect(variantValues(params, 0)).toEqual({});
    const v = variantValues(params, 3).rps;
    expect(v).toBeGreaterThanOrEqual(900);
    expect(v).toBeLessThanOrEqual(1100);
    expect(variantValues(params, 3).rps).toBe(v);
  });
});

describe("browser store", () => {
  it("keeps signed-out attempts apart from unsent ones and drops what was sent", () => {
    const memory = new Map<string, string>();
    const store = { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => void memory.set(k, v) };
    expect(read(store)).toEqual(EMPTY);
    const a = attempt({ id: "anon-0001" });
    const b = attempt({ id: "mine-0001", passed: false, patternIds: ["P3"] });
    write(store, add(add(read(store), a, false), b, true));
    const local = read(store);
    expect([local.anon.length, local.pending.length, local.failed.x]).toEqual([1, 1, true]);
    expect(Object.keys(mastery({}, local, false))).toEqual(["P1"]);
    expect(Object.keys(mastery({}, local, true))).toEqual(["P3"]);
    expect(drop(local, new Set(["anon-0001", "mine-0001"]))).toMatchObject({ anon: [], pending: [] });
  });
});

describe("an attempt older than the saved review", () => {
  it("counts without throwing and without moving the dates back", () => {
    const server = applyAttempts({}, [attempt({ createdAt: at(9).toISOString() })]);
    const local = { ...EMPTY, pending: [attempt({ createdAt: at(1).toISOString() })] };
    const m = mastery(server, local, true).P1;
    expect([m.fsrs.reps, m.lastSeen]).toEqual([2, at(9).toISOString()]);
  });
});
