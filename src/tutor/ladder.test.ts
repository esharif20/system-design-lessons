import { describe, expect, it } from "vitest";
import { ceilingFor, nextRung } from "./ladder";
import { findLeaks } from "./leak";

const t0 = new Date("2026-12-10T12:00:00Z");
const after = (min: number) => new Date(t0.getTime() + min * 60_000);

describe("ceilingFor", () => {
  it("opens one rung per run and one per two minutes, at most 4", () => {
    expect(ceilingFor(0, t0, t0)).toBe(0);
    expect(ceilingFor(1, t0, after(1.9))).toBe(1);
    expect(ceilingFor(1, t0, after(2))).toBe(2);
    expect(ceilingFor(0, t0, after(6))).toBe(3);
    expect(ceilingFor(9, t0, after(60))).toBe(4);
    expect(ceilingFor(1, t0, after(-5))).toBe(1); // a clock behind the session start gives no time credit
  });
});

describe("nextRung", () => {
  it("climbs one rung per hint, holds at the ceiling, and reveals only on show me", () => {
    expect(nextRung(0, 0, false)).toBeNull();
    expect(nextRung(0, 3, false)).toBe(1);
    expect(nextRung(2, 3, false)).toBe(3);
    expect(nextRung(5, 3, false)).toBe(3);
    expect(nextRung(5, 4, false)).toBe(4);
    expect(nextRung(0, 0, true)).toBe(5);
  });
});

describe("findLeaks", () => {
  const g = {
    missing: ["cache"],
    referenceLists: [["load balancer", "app server", "cache", "database"], ["load balancer", "app server", "database", "replica set"]],
    learnerWords: ["load balancer", "app server", "database"],
    numbers: [157.6, 0.4, 250, 1000],
  };
  it("passes a hint that uses only the learner's parts and the run's numbers", () => {
    expect(findLeaks("Your database is the part every view waits on: p99 is 158 ms against 250 ms, with 40% of reads failing.", g)).toEqual([]);
    expect(findLeaks("Look at your load balancer, app server and database in turn.", g)).toEqual([]);
  });
  it("rejects a hint naming a part the learner lacks, in any case or plural", () => {
    expect(findLeaks("Have you thought about Caches?", g).map((l) => l.kind)).toEqual(["names_missing"]);
    expect(findLeaks("A cache-aside read helps.", g).map((l) => l.kind)).toContain("names_missing");
    expect(findLeaks("This is about caching.", g).map((l) => l.kind)).toEqual(["names_missing"]);
    expect(findLeaks("Keep reads cached.", g).map((l) => l.kind)).toEqual(["names_missing"]);
  });
  it("rejects a hint listing a reference design's parts", () => {
    expect(findLeaks("Put a load balancer, app server and replica set in front.", g).map((l) => l.kind)).toEqual(["reference_list"]);
  });
  // GH-67 review 3 and 5: "-ing" names are their own words, and numbers written out count too.
  it("rejects load balancing, rate limiting and written-out numbers", () => {
    const lb = { ...g, missing: ["load balancer", "load balancing"] };
    expect(findLeaks("Spread requests across several servers with load balancing.", lb).map((l) => l.kind)).toEqual(["names_missing"]);
    expect(findLeaks("Rate limiting would help.", { ...g, missing: ["rate limiter", "rate limiting"] }).map((l) => l.kind)).toEqual(["names_missing"]);
    expect(findLeaks("Your p99 is about ten times the limit.", g).map((l) => l.detail)).toEqual(["ten"]);
    expect(findLeaks("Try twenty-five instances.", g).map((l) => l.detail)).toEqual(["twenty-five"]);
    expect(findLeaks("One part, and a thousand requests a second.", g)).toEqual([]);
  });

  it("rejects numbers the run did not produce", () => {
    expect(findLeaks("Try 4 instances and a 0.9 hit rate.", g).map((l) => l.detail)).toEqual(["4", "0.9"]);
    expect(findLeaks("About 1,000 a second.", g)).toEqual([]);
  });
});
