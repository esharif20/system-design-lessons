import { describe, expect, it } from "vitest";
import { sliceHref, sliceQuery } from "./route";

describe("slice URLs", () => {
  it("read level, seed and mode, with safe defaults", () => {
    expect(sliceQuery({})).toEqual({ level: "senior", seed: 1, mode: "interview" });
    expect(sliceQuery({ level: "staff", v: "4", mode: "build" })).toEqual({ level: "staff", seed: 4, mode: "build" });
    expect(sliceQuery({ level: "principal", v: "x", mode: ["build"] })).toEqual({ level: "senior", seed: 1, mode: "interview" });
  });
  it("round trip", () => {
    const href = sliceHref("video-streaming", "play-position", { level: "mid", seed: 3, mode: "build" });
    expect(href).toBe("/practice/slices/video-streaming/play-position?level=mid&v=3&mode=build");
    expect(sliceQuery(Object.fromEntries(new URL(href, "http://x").searchParams))).toEqual({ level: "mid", seed: 3, mode: "build" });
  });
});
