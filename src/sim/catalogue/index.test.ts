import { describe, expect, it } from "vitest";
import { PROFILES, PROTOCOLS, type ComponentType } from "@/src/contracts";
import { CATALOGUE, PROTOCOL_RTT_MS, allProfiles, getProfile, type Range } from "./index";

const ranges = (o: unknown, path = ""): [string, Range][] =>
  o && typeof o === "object"
    ? "source" in (o as object) && "typical" in (o as object)
      ? [[path, o as Range]]
      : Object.entries(o as object).flatMap(([k, v]) => ranges(v, `${path}.${k}`))
    : [];

describe("catalogue", () => {
  it("has exactly one profile per id in PROFILES", () => {
    for (const t of Object.keys(PROFILES) as ComponentType[]) {
      expect(Object.keys(CATALOGUE[t]).sort()).toEqual([...PROFILES[t]].sort());
      for (const id of PROFILES[t]) expect(getProfile(t, id)).toMatchObject({ type: t, id });
    }
    expect(allProfiles().length).toBe(Object.values(PROFILES).flat().length);
  });
  it("gives every range a source and low <= typical <= high", () => {
    const all = [...allProfiles().flatMap((p) => ranges(p, `${p.type}/${p.id}`)), ...ranges(PROTOCOL_RTT_MS, "protocol")];
    expect(all.length).toBeGreaterThan(50);
    for (const [path, r] of all) {
      expect(r.source.length, path).toBeGreaterThan(10);
      expect(r.low, path).toBeLessThanOrEqual(r.typical);
      expect(r.typical, path).toBeLessThanOrEqual(r.high);
      expect(r.low, path).toBeGreaterThanOrEqual(0);
    }
  });
  // Confluent plans on 5 to 12 MB/s into one partition, by cluster type; messages here are 1 KB.
  it("lets one Kafka partition take a published rate, about 10,000 messages a second", () => {
    const { writeMs, defaults } = getProfile("queue", "kafka");
    expect(writeMs.typical).toBe(2);
    expect((defaults.concurrency / writeMs.typical) * 1000).toBe(10_000);
  });
  it("makes generic profiles exponential with no cost, and inproc free", () => {
    for (const p of allProfiles().filter((p) => p.id === "generic")) {
      expect(p.serviceCv).toBe(1);
      expect(p.usdPerInstanceMonth.typical).toBe(0);
    }
    expect(PROTOCOL_RTT_MS.inproc.high).toBe(0);
    expect(Object.keys(PROTOCOL_RTT_MS).sort()).toEqual([...PROTOCOLS].sort());
    expect(getProfile("client", "browser").readMs.typical).toBe(0);
  });
});
