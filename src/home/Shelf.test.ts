// jsdom lays nothing out, so the shelf's one size cap is checked in the stylesheet itself.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./home.css", import.meta.url), "utf8");

describe("book covers on the shelf", () => {
  it("share one cap in px, with none of their own for coming books or wide screens", () => {
    const caps = [...css.matchAll(/([^{}\n]*\.bk-cover)\s*\{[^}]*max-inline-size:\s*([^;]+);/g)].map((m) => [m[1].trim(), m[2]]);
    expect(caps).toEqual([[".bk-cover", "240px"], [".bk-cover", "none"]]); // "none" is the phone's 96px column
  });
});
