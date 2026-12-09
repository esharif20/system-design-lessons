# Managed vs self-built RAG options (fact-check, as of 2026-12-09)

All facts fetched 2026-12-09 from official docs only. Corpus: ~12 books, ~4M tokens, ~8,000 chunks, single private owner.

Sources: [GFS] https://ai.google.dev/gemini-api/docs/file-search ; [GP] https://ai.google.dev/gemini-api/docs/pricing ; [GE] https://ai.google.dev/gemini-api/docs/embeddings ; [RB] https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/rag-engine/rag-engine-billing ; [RM] https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/rag-engine/deployment-modes ; [VP] https://cloud.google.com/products/gemini-enterprise-agent-platform/pricing (Vertex pricing) ; [SP] https://cloud.google.com/spanner/pricing ; [AS] https://cloud.google.com/generative-ai-app-builder/pricing ; [NP] https://neon.com/docs/introduction/plans ; [NV] https://neon.com/docs/extensions/pgvector

## 1. Gemini API File Search
- Exists; managed RAG tool ("imports, chunks, and indexes your data") [GFS, 2026-12-09].
- Pricing: pay embeddings at indexing only; storage free; query-time embeddings free; retrieved tokens billed as normal context tokens [GFS#pricing, GP]. Indexing rate = embedding price: gemini-embedding-2 $0.20/1M text, or gemini-embedding-001 $0.15/1M [GP]. The docs do not say which model a text store uses (see item 4). 4M tokens ~ $0.60-0.80 once.
- Limits: 100 MB per document. Total store size per project by tier: Free 1 GB, Tier 1 10 GB, Tier 2 100 GB, Tier 3 1 TB. Counted as input plus embeddings, typically ~3x input. Keep each store under 20 GB [GFS#limitations]. Not usable with Live API; cannot combine with Google Search / URL Context tools.
- Chunking: controllable via `chunking_config.white_space_config` (`max_tokens_per_chunk`, `max_overlap_tokens`) [GFS]. Only whitespace-token chunking is documented. No semantic/structure-aware option documented.
- Citations: yes. `file_citation` annotations carry `page_number` for paginated files such as PDFs [GFS]. Custom metadata filter supported (`metadata_filter`).
- Hybrid/keyword search or reranking: NOT documented anywhere on the File Search page (searched for hybrid, rerank: no hits). Treat as dense-only, unverified.
- Data use: paid tier "Used to improve our products: No" [GP, 2026-12-09]; free tier yes. Applies to embeddings and Batch rows too.
- Other: structured output combinable with File Search on Gemini 3+ models [GFS].
- VERDICT: Exists, effectively free to run (about $1 indexing, no idle cost, scale-to-zero by nature), page-number citations. Weak spots: no hybrid/rerank, opaque retrieval, only token-window chunking, so poor for an eval-driven "accurate RAG" project where you need to tune retrieval. Good baseline to benchmark against.

## 2. Vertex AI RAG Engine ("RAG Engine on Gemini Enterprise Agent Platform")
- Two deployment modes: Serverless (recommended, "most affordable") and Spanner mode (default if you do not choose) [RM, 2026-12-09].
- Spanner mode tiers: Basic (default; fixed, low-compute), Scaled (autoscaling), and Unprovisioned (deletes the Spanner instance and all RAG data, halts billing, irreversible) [RM, RB].
- Idle cost, Spanner mode: Basic = Spanner Enterprise edition, 100 processing units with backup; Scaled = from 1 node (1,000 PU) up to 10 nodes [RB]. Spanner Enterprise list price $1.23/node-hour (first/default region column) [SP], so 100 PU ~ $0.123/h ~ $90/month (730 h) plus storage and backup. No scale to zero; billing stops only by Unprovisioned (delete).
- Serverless mode: RAG-managed DB is free for resources/orchestration; by default provisions a Vector Search 2.0 (Agent Retrieval) collection in your project, billed directly [RM]. Embedding via your chosen model; default parser and fixed-size chunking free; LLM parser / Document AI parser / LLM reranker / ranking API billed separately [RB].
- Other vector DBs supported: Vertex Vector Search (1.0 and 2.0), Feature Store, Weaviate, Pinecone, Agent Platform Search [docs nav, RM].
- Vector Search 2.0 / Agent Retrieval pricing [VP]: Performance-Optimized CU $0.065/h (2 GB RAM) ~ $47/month if an ANN index is provisioned; Storage-Optimized CU $2.30/h (1 TB SSD); data write $0.45/GiB; storage $0.000411/GiB-hour (~$0.30/GiB-month); reads $0.06 per 100k; writes $0.18 per 100k. The payload DB can serve exact KNN without an ANN CU (per [VP] text: "can be also queried directly for exact K-Nearest Neighbor (KNN)"), which would be near-zero idle for 8k vectors; confirm by test, since Serverless mode may auto-create an ANN index.
- Vector Search 1.0: billed per node-hour for each VM hosting a deployed index [VP]; the e2-standard-2 rate is $0.077/h (~$56/month always on) per the machine table on the same page. Idle cost is real while an index is deployed.
- VERDICT: Not scale-to-zero in default Spanner mode (~$90/month floor). Serverless mode is possible but billing depends on the Vector Search 2.0 choice and has Preview terms and region allowlist notes. Overkill and costlier than pgvector for 8k chunks.

## 3. Vertex AI Search / Agent Search (Agent Builder / AI Applications)
- General (pay-as-you-go) model: Standard $1.50 / 1,000 queries; Enterprise $4.00 / 1,000 queries; Advanced Generative Answers +$4.00 / 1,000; data indexed $5.00/GB-month with first 10 GB free (per pricing example); free trial 10,000 queries per account per month [AS, 2026-12-09].
- Configurable model: monthly subscription, minimum commitment 1,000 QPM and 50 GB storage [AS].
- VERDICT: General model has no idle charge and 4M tokens (~16 MB text) is under the 10 GB free indexed tier, so cost ~ $0 at personal volume. Configurable model has a hard monthly minimum; avoid. Semantic retrieval, but a black box with less retrieval control than self-built. Needs GCP project/console setup beyond the Gemini API key. Viable "cheap managed" alternative; not verified here: page-level citations, hybrid, or whether the free tier covers non-trial use.

## 4. Gemini embedding models (Gemini API)
- `gemini-embedding-2` (latest, multimodal): text $0.20/1M standard, $0.10/1M batch (paid); free tier free but data used to improve products; paid tier not [GP]. Input limit 8,192 tokens [GE]. Default 3072 dims; flexible 128-3072; recommended 768, 1536, 3072 (Matryoshka truncation via `output_dimensionality`) [GE]. Single aggregated embedding for multiple inputs, unlike -001 [GE].
- `gemini-embedding-001` (text only): $0.15/1M standard, $0.075/1M batch [GP]. Input limit 2,048 tokens; dims 128-3072, recommended 768/1536/3072 [GE]. Supports `task_type` (embedding-2 uses a different task format) [GE].
- MTEB-style truncation table on the page: 2048 -> 68.16, 1536 -> 68.17, 768 -> 67.99, 512 -> 67.55, 256 -> 66.19, 128 -> 63.31 [GE]. 768 loses ~0.2 pts versus 1536.
- Cost to embed 4M tokens: embedding-2 $0.80 std / $0.40 batch; -001 $0.60 std / $0.30 batch.
- Caveat: docs say 3072 default output; truncated vectors may need re-normalising by you (check the doc's note before relying on it).
- VERDICT: Use gemini-embedding-2 (or -001), 768 dims, batch for the one-off index. Embedding the corpus costs under $1.

## 5. pgvector on Neon Free
- Supported: yes, pgvector extension documented for Neon Postgres [NV, 2026-12-09].
- HNSW (and IVFFlat) max dims: `vector` up to 2,000; `halfvec` up to 4,000; `bit` up to 64,000; `sparsevec` up to 1,000 non-zero [NV]. So a 3,072-dim `vector` CANNOT be HNSW-indexed; 3,072-dim `halfvec` can, and 768 `vector` can.
- Neon Free limits: 1 GB storage per project (20 GB account total), 100 CU-hours/project, up to 2 CU (8 GB RAM), scale to zero after 5 min, 10 branches/project [NP, 2026-12-09].
- Storage estimate for 8,000 chunks (my arithmetic, not an official figure): 768-dim halfvec = 2 B x 768 = ~1.5 KB/row -> ~12 MB raw; 3,072-dim vector = 4 B x 3072 = ~12 KB/row -> ~98 MB raw (and not HNSW-indexable as `vector`). HNSW index adds roughly 1-2x the vector size (rule of thumb, unverified). Chunk text ~16 MB (4M tokens). Either fits in 1 GB comfortably (768 halfvec total ~40-60 MB; 3072 halfvec ~ 100 MB + index).
- Cold-start note: scale to zero after 5 min means first query after idle has a compute wake-up delay (not measured here).
- VERDICT: Best fit. Full control over chunking, hybrid (add tsvector/BM25-style full-text) and reranking, near-zero idle cost, fits free tier. Use 768 or 1536 `halfvec` with HNSW.

## Overall recommendation
Self-build on Neon pgvector (halfvec 768, gemini-embedding-2 batch, Postgres FTS for hybrid, LLM or API rerank) as the main system; use Gemini File Search as a cheap managed baseline/comparison arm in evals. Skip RAG Engine Spanner mode (~$90/mo floor).
