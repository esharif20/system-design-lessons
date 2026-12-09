import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bookIds, countScenarios, homeCounts, shelf } from "./counts";
import { STEPS } from "./steps";

describe("home counts", () => {
  it("counts the real content", () => {
    const c = homeCounts();
    expect(c.books).toBeGreaterThanOrEqual(1);
    expect(c.scenarios).toBeGreaterThanOrEqual(2);
    expect(c.liveChapters).toBeGreaterThanOrEqual(1);
  });

  it("counts only directories that hold the files", () => {
    const d = mkdtempSync(path.join(tmpdir(), "content-"));
    mkdirSync(path.join(d, "b/ch01/scenarios/a"), { recursive: true });
    mkdirSync(path.join(d, "b/ch01/scenarios/empty"), { recursive: true });
    writeFileSync(path.join(d, "b/book.json"), "{}");
    writeFileSync(path.join(d, "b/ch01/scenarios/a/scenario.json"), "{}");
    expect(bookIds(d)).toEqual(["b"]);
    expect(countScenarios(d)).toBe(1);
  });

  it("shelf lists the live book with a link and AI Engineering as coming", () => {
    const s = shelf();
    expect(s[0].href).toBe(`/books/${s[0].id}`);
    expect(s[0].total).toBe(12);
    const last = s[s.length - 1];
    expect(last.title).toBe("AI Engineering");
    expect(last.href).toBeUndefined();
  });

  it("has eight steps", () => {
    expect(STEPS).toHaveLength(8);
  });
});
