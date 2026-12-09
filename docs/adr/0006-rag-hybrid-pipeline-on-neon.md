# 0006 Self-built hybrid RAG on Neon, with Gemini File Search as a baseline

Status: accepted, 9 December 2026

## Context
The books are the main source, and reading them is hard without help. DDIA alone is about 227,000 words (about 300K tokens), above the roughly 200K tokens where putting everything in the prompt still works. Twelve books come to about 4M tokens. RAG over the book text is therefore justified. RAG over a single chapter's notes, which fit in a prompt, is not.

Managed options:
- **Gemini File Search:** about $1 to index 4M tokens, with free storage and page-number citations. But chunking is whitespace-only, and the docs mention no hybrid search or reranking.
- **Vertex AI RAG Engine:** its default Spanner store costs about $90 a month even when idle, so it doesn't scale to zero.
- **Vertex Vector Search:** about $56 a month for a deployed node.
- **Pinecone:** popular, and has a free serverless tier. But it adds a second database to keep in sync, and keyword search, metadata and access rules would sit apart from the vectors. pgvector keeps hybrid search in one SQL query, in the database we already have.

## Decision
Build our own pipeline in the Neon database we already use:
- Chunk on the book's own sections, keeping the page number with each chunk.
- Add a short context sentence to each chunk, written by Haiku with the chapter as context, not the whole book. A 300K-token prompt would hit Haiku's 5x price step above 100K tokens.
- Embed with `gemini-embedding-2` through the batch API ($0.10 per 1M tokens), truncated to 768-dimension `halfvec`.
- Index with HNSW, alongside Postgres full-text search.
- Merge keyword and vector results with reciprocal rank fusion (k = 60) and answer with page citations. A reranker is undecided and has no cost line yet; it is added only if it wins on the eval set.

Run Gemini File Search on the same eval set as a baseline. Each step stays only if it improves recall@k on 40 to 60 questions whose answer pages are known.

Access: book passages are for the owner only. The public site never returns them.

## Consequences
- One database, no new service, and it scales to zero. 8,000 chunks take about 12 MB.
- Retrieval sits behind one interface in `src/rag/`, so switching to a dedicated vector database touches one module. Revisit when any of these happens: the index passes about 1M vectors, retrieval p95 (measured, excluding Neon cold start) passes 100 ms, or users can upload their own documents (many tenants).
- "Pipeline compared with Google's managed RAG, measured" becomes an eval table in the report.
- The index serves three uses: Ask the book, an MCP server, and a CI check of every page reference in the public content.
- The book text sits in a cloud database. This replaces the brief's "book text never leaves my laptop" rule, with the owner's agreement.

## Amendment, 9 December 2026: context sentences off by default

The GH-32 eval (evals/REPORT.md, 50 questions over ddia-1e) found no measurable gain from context
sentences: hybrid search scored recall@5 100% and MRR 0.920 with them, and 100% and 0.925 without.
By this ADR's rule a step stays only if it improves recall@k, so `pnpm rag:ingest` no longer writes
them. The code stays behind `--context`, so a later book can be tested again. The ddia-1e sentences
were already paid for and are kept in its index.

Hybrid fusion stays (recall@5 100% against 98% for vector or keyword alone). Our pipeline also beat
Gemini File Search on recall@5 (100% against 92%). No reranker was tried.
