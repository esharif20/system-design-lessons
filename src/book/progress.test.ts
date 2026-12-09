import { describe, expect, it } from "vitest";
import { parseProgress, summarise } from "./progress";

describe("progress", () => {
  it("ignores junk", () => {
    expect(parseProgress(null)).toEqual({});
    expect(parseProgress("nope")).toEqual({});
    expect(parseProgress("[1]")).toEqual({});
    expect(parseProgress('{"a":{"stars":"x"},"b":{"stars":9}}')).toEqual({ b: { stars: 3 } });
  });
  it("sums stars and scenarios for one book only", () => {
    const p = parseProgress('{"ddia-1e.1.a":{"stars":2},"ddia-1e.1.b":{"stars":3},"other.1.a":{"stars":1}}');
    expect(summarise(p, "ddia-1e")).toEqual({ done: 2, stars: 5 });
  });
});
