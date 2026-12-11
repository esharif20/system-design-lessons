import { expect, it } from "vitest";
import { glossOf, LAB_TERMS, termOf } from "./glossary";

it("glosses each lab term in one short line", () => {
  for (const t of LAB_TERMS) {
    expect(t.gloss.length, t.term).toBeLessThanOrEqual(48);
    expect(t.definition.length, t.term).toBeGreaterThan(t.gloss.length);
  }
});

it("finds a term however it is capitalised", () => {
  expect(termOf("lru")?.term).toBe("LRU");
  expect(glossOf("Write amplification")).toBe("bytes written to disk per byte you wrote");
  expect(termOf("nonsense")).toBeNull();
});
