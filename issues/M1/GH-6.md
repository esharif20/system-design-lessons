# GH-6: Chapter 1 content: book, terms, home timeline scenario

Milestone M1 (chapter 1 slice, core logic). Lane B.

`content/ddia-1e/book.json` (12 chapters, 1 live, 2-12 coming), `content/ddia-1e/ch01/terms.json`, and scenario `ddia-1e.1.home-timeline` (50M users): `scenario.json` (brief, palette, estimates, test cases with real load numbers, three reference solutions ranked worst to best: fan-out on read, fan-out on write, hybrid for celebrity accounts, each a valid DesignGraph) and `hidden.json` (fact sheet, estimate bands, rubric of binary checks).
Copyright (ADR 0008): read the chapter from `books/ddia-1e.pdf` in the main checkout with pdftotext into a scratch folder outside the repo. Use the book's terms word for word and cite pages; never copy a sentence. Content stays unpublished until the owner reviews it.
Acceptance: `src/content/content.test.ts` loads every file through the loaders, validates the schemas, and checks each reference graph survives `graphToElements` then `canvasToGraph` unchanged by `graphHash`. Checking that the references rank in order on the simulator waits for lane A.

Verify: `pnpm vitest run src/content`
