# 0008 Book content: original writing, exact terms, owner-only passages

Status: accepted, 9 December 2026

## Context
The app's content comes from books I own. I want the book's own language, but the books are copyrighted.

## Decision
- PDFs live in `books/`, which git ignores, and are never committed.
- Each chapter is built in a Claude Code session that reads that chapter from the PDF and writes original content into `content/<book>/<chapter>/`: the explainer and its diagrams, scenarios, fact sheets, reference solutions, a rubric, and key terms with page references. I review every chapter before it goes live.
- Public content uses the book's terms and concept names word for word ("write skew", "read-your-writes") and cites pages ("DDIA 1e, ch. 7, p. 242"). It never copies paragraphs.
- Book passages appear only in the owner-only "Ask the book" feature (ADR 0006).
- Third-party content: the System Design Primer is CC BY 4.0, so it can be used with attribution. ByteByteGo's system-design-101 and karanpratapsingh/system-design are CC BY-NC-ND, so neither is used.

Where book text may and may not appear, now that it is indexed in Neon:
- **Neon:** passages are stored, and only owner-only routes read them.
- **Repo (public):** never. Eval fixtures and golden sets hold chunk IDs and page numbers, never passages.
- **CI logs and promptfoo output:** never. The citation check and the retrieval evals print IDs, page numbers and pass or fail only. Any eval that needs passages runs locally.
- **Langfuse traces:** Ask the book traces record chunk IDs, not passage text. Passages are masked before export.
- **Vercel:** passages pass through functions for the owner only. It's unverified whether Hobby's training clause covers data passing through functions. If it does, Ask the book moves to a local route or the plan moves to Pro.

## Consequences
- Chapter text passes through Anthropic and Google APIs for processing. The content-build sessions read it locally, and indexing uses only paid tiers that don't train on it.
- A CI check confirms that every page reference matches the index.

## Amendment, 9 December 2026

Our PDF is a calibre ebook without print page numbers. Public content cites chapter and section
("DDIA 1e, ch. 1, Describing Load"), which holds for every printing. The PDF page is kept in each
reference for the citation check against the index, and is not shown.

## Amendment, 9 December 2026: cite by section

The owner's PDF has no printed page numbers (a calibre conversion), so PDF page numbers would mislead
readers of the printed book. Public content cites by chapter and section only, for example
"DDIA 1e, ch. 1, Describing Load". PDF pages stay internal: in the RAG index, the owner-only Ask the book
and the hidden audit reports.

## Amendment, 9 December 2026: "Ask the book" stays local
The owner decided that `/ask` and `/api/ask` are off in production (404). Book passages never pass through hosted functions; the feature runs only on the owner's Mac (`next dev`). Revisit only if the owner asks.
