import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadPatterns, loadProblem, loadProblems } from "./load";

describe("loaders", () => {
  it("loads the patterns and every problem under its pattern's directory", () => {
    expect(loadPatterns().map((p) => p.id)).toContain("P15");
    const ids = loadProblems().map((p) => p.id);
    expect(ids).toEqual(expect.arrayContaining(["one-database-melts", "burst-you-cannot-absorb"]));
    expect(loadProblem("one-database-melts").pattern).toBe("P3");
    expect(() => loadProblem("nope")).toThrow(/unknown problem/);
  });

  it("rejects a problem filed under another pattern or a file name that differs from its id", () => {
    const real = path.join(process.cwd(), "content");
    const dir = mkdtempSync(path.join(tmpdir(), "problems-"));
    writeFileSync(path.join(dir, "patterns.json"), readFileSync(path.join(real, "patterns.json")));
    const p = readFileSync(path.join(real, "problems", "caching", "one-database-melts.json"), "utf8");
    mkdirSync(path.join(dir, "problems", "queues"), { recursive: true });
    writeFileSync(path.join(dir, "problems", "queues", "one-database-melts.json"), p);
    expect(() => loadProblems(dir)).toThrow(/filed under P7/);
    mkdirSync(path.join(dir, "problems", "caching"), { recursive: true });
    writeFileSync(path.join(dir, "problems", "queues", "one-database-melts.json"), "[]");
    writeFileSync(path.join(dir, "problems", "caching", "other-name.json"), p);
    expect(() => loadProblems(dir)).toThrow(/does not match the file name/);
  });
});
