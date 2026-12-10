import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { QUESTIONS, RETRIEVAL } from "./data";

const report = readFileSync("evals/REPORT.md", "utf8");

describe("engineering figures", () => {
  it("match the eval report", () => {
    for (const r of RETRIEVAL) expect(report).toContain(`| ${r.arm} | ${r.at1} | ${r.at5} | ${r.at10} | ${r.mrr} |`);
    expect(report).toContain(`${QUESTIONS} questions`);
  });
});
