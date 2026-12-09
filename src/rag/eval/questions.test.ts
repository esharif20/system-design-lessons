// The eval set's shape (GH-32): 50 questions, at least 10 on chapter 1, every chapter covered, each
// with PDF answer pages. Its answers were checked against the book locally; CI has no book.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Question } from "./run";

const set = JSON.parse(readFileSync(path.join(process.cwd(), "evals/rag/questions.json"), "utf8")) as { book: string; questions: Question[] };

describe("evals/rag/questions.json", () => {
  it("has 50 questions with unique ids over every chapter of DDIA 1e, at least 10 on chapter 1", () => {
    expect(set.book).toBe("ddia-1e");
    expect(set.questions).toHaveLength(50);
    expect(new Set(set.questions.map((q) => q.id)).size).toBe(50);
    expect(set.questions.filter((q) => q.chapter === 1).length).toBeGreaterThanOrEqual(10);
    expect([...new Set(set.questions.map((q) => q.chapter))].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it("gives each question its PDF answer pages, ascending", () => {
    for (const q of set.questions) {
      expect(q.question.length).toBeGreaterThan(10);
      expect(q.pages.length).toBeGreaterThan(0);
      expect(q.pages.every((p) => Number.isInteger(p) && p > 0)).toBe(true);
      expect([...q.pages].sort((a, b) => a - b)).toEqual(q.pages);
    }
  });
});
