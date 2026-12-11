import { describe, expect, it } from "vitest";
import { readLedger, recheck, recordChoice, type Choice } from "./ledger";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const c: Choice = { pairId: "log-or-direct", choice: "a", predicted: "b", winner: "a", flip: { winner: "b", above: 4500 }, valueAtChoice: 3000, unit: "saves a second", seed: 2, level: "senior", at: "2026-12-11T12:00:00.000Z" };

describe("the choice ledger", () => {
  it("keeps one choice per pair, per slice", () => {
    const s = mem();
    recordChoice(s, "slice.video-streaming.play-position", c);
    recordChoice(s, "slice.video-streaming.play-position", { ...c, choice: "b" });
    expect(Object.keys(readLedger(s, "slice.video-streaming.play-position"))).toEqual(["log-or-direct"]);
    expect(readLedger(s, "slice.video-streaming.play-position")["log-or-direct"].choice).toBe("b");
    expect(readLedger(s, "slice.other.x")).toEqual({});
  });
  it("survives a broken store", () => {
    expect(readLedger({ getItem: () => "{", setItem: () => {} }, "x")).toEqual({});
  });
  it("asks again on another variant, saying whether its number crosses the flip point", () => {
    expect(recheck(c, 3000, 2)).toBeNull();
    expect(recheck(c, 10000, 5)).toBe("Last time you chose A at 3,000 saves a second. This variant runs at 10,000 saves a second, across the flip point at 4,500. Does your choice hold?");
    expect(recheck(c, 4000, 5)).toMatch(/on the same side of the flip point/);
    expect(recheck({ ...c, flip: null }, 4000, 5)).toBe("Last time you chose A at 3,000 saves a second. Does it hold here?");
  });
});
