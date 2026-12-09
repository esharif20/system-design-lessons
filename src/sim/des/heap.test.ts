import { describe, expect, it } from "vitest";
import { EventHeap } from "./heap";
import { mulberry32 } from "../rng";

describe("EventHeap", () => {
  it("pops in time order, ties first in first out", () => {
    const h = new EventHeap();
    const out: string[] = [];
    const rng = mulberry32(3);
    const times = Array.from({ length: 500 }, () => Math.floor(rng() * 50));
    times.forEach((t, i) => h.push(t, () => out.push(`${t}:${i}`)));
    const popped: number[] = [];
    while (h.size) {
      popped.push(h.pop());
      h.nextAction!();
    }
    expect(popped).toEqual([...times].sort((a, b) => a - b));
    const expected = times.map((t, i) => ({ t, i })).sort((a, b) => a.t - b.t || a.i - b.i).map(({ t, i }) => `${t}:${i}`);
    expect(out).toEqual(expected);
  });
});
