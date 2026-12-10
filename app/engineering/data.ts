// Every figure on /engineering. data.test.ts checks the retrieval rows against evals/REPORT.md; caps
// and limits are imported from budget.config, so they cannot drift.

export const REPO = "https://github.com/esharif20/system-design-lessons";
export const source = (path: string) => `${REPO}/blob/main/${path}`;

// evals/REPORT.md, run 9 December 2026: 50 questions on one book.
export const QUESTIONS = 50;
export const RETRIEVAL = [
  { arm: "keyword", label: "Keyword only", at1: "74%", at5: "98%", at10: "98%", mrr: "0.834" },
  { arm: "vector", label: "Vector only", at1: "90%", at5: "98%", at10: "100%", mrr: "0.939" },
  { arm: "hybrid", label: "Hybrid (the one in use)", at1: "86%", at5: "100%", at10: "100%", mrr: "0.920" },
  { arm: "hybrid-no-context", label: "Hybrid without context sentences", at1: "86%", at5: "100%", at10: "100%", mrr: "0.925" },
  { arm: "file-search", label: "Gemini File Search (managed)", at1: "74%", at5: "92%", at10: "92%", mrr: "0.813" },
] as const;

// A local `pnpm rag:cite` run. `ours` claims are flagged as our own reasoning: reported, not judged.
export const CITATIONS = {
  date: "10 December 2026",
  chapters: [
    { chapter: 1, claims: 202, ours: 20 },
    { chapter: 2, claims: 260, ours: 12 },
  ],
  failing: 0,
} as const;
