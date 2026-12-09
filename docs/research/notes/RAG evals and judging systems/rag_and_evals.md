# RAG and LLM evaluation best practice, applied to a system-design practice app (as of 2026-12-09)

Source quality note: primary = Anthropic posts, pgvector README, Hamel Husain FAQ, Eugene Yan essay, Ragas docs, vendor price pages. Several items came from search summaries only (flagged). Pricing changes often; re-check before budgeting.

## 1. RAG best practice (2025-2026)

### Takeaway
The proven stack is: contextualised chunks, hybrid BM25 + vector retrieval fused with RRF, a reranker, then top-20 into the prompt. But if the corpus fits in the context window and is cached, skip RAG entirely. Anthropic's own guidance is that under 200k tokens you should just put the knowledge base in the prompt.

### Cited Findings
- Contextual Retrieval = contextual embeddings + contextual BM25. It cuts failed retrievals by 49%, and by 67% with reranking. Top-20 failure rate: 5.7% -> 3.7% (contextual embeddings) -> 2.9% (+BM25) -> 1.9% (+rerank). — [Anthropic](https://www.anthropic.com/engineering/contextual-retrieval)
- The reranking recipe used top-150 initial candidates, a Cohere reranker, then top-20 to the model. Anthropic found top-20 beats top-10 and top-5. Voyage and Gemini embeddings were best of those tested. — [Anthropic](https://www.anthropic.com/engineering/contextual-retrieval)
- One-time cost to generate chunk context with prompt caching was $1.02 per million document tokens (800-token chunks, 8k-token docs, ~100 tokens of context per chunk). — [Anthropic](https://www.anthropic.com/engineering/contextual-retrieval)
- Critique: the 67% figure measures only top-k "golden chunk" failure rate, not end-to-end answer quality. — [Medium critique](https://medium.com/almond-ai/responding-to-anthropics-contextual-retrieval-for-rag-apps-why-context-is-not-all-you-need-af503985aa55) (secondary)
- Long context versus RAG: "If your knowledge base is smaller than 200,000 tokens (about 500 pages), you can just include the entire knowledge base in the prompt... no need for RAG." Prompt caching cuts latency >2x and cost up to 90%. — [Anthropic](https://www.anthropic.com/engineering/contextual-retrieval)
- A long-context RAG study suggests corpora under ~128k tokens (2M for Gemini) can skip retrieval. Most LLMs' RAG performance only improved up to 16-32k tokens of retrieved context. Costs in the paper are from 2024. — [arXiv 2411.03538](https://arxiv.org/pdf/2411.03538)
- Caching only pays if the context is shared across requests. Per-user or per-session context loses the discount. Long context is weaker at precise, cited answers. — [search summary, mixed blogs incl. Redis/dev.to](https://redis.io/en/blog/rag-vs-large-context-window-ai-apps/) (secondary)
- Hybrid search in Postgres: run tsvector (GIN index) and pgvector queries separately, merge with Reciprocal Rank Fusion in one SQL query. RRF avoids score normalisation; constant k=60 is the default and should stay unless you measure better. — [Supabase](https://supabase.com/docs/guides/ai/hybrid-search), [DigitalOcean](https://docs.digitalocean.com/products/vector-databases/postgresql/how-to/use-hybrid-search/), [Neon guide](https://neon.com/guides/hybrid-search-postgres-bm25-vector-rrf)
- Caveat: Postgres `ts_rank` is not true BM25. Neon's guide covers a BM25 extension option. One blog's "62% -> 84% precision" is anecdotal, do not cite as a benchmark. — [DEV post](https://dev.to/lpossamai/building-hybrid-search-for-rag-combining-pgvector-and-full-text-search-with-reciprocal-rank-fusion-6nk)
- Agentic retrieval: Claude Code's creator said early versions used RAG with a local vector DB, and agentic search (grep/glob/read in a loop) proved generally better for code; embeddings go stale as files change. — [secondary summary of public statements](https://dev.to/harrisonsec/agent-retrieval-is-a-cost-curve-problem-why-claude-code-doesnt-use-rag-5c6m); academic angle: [arXiv 2605.15184](https://arxiv.org/abs/2605.15184) (listed, not read)
- Embedding prices ($/1M tokens): voyage-4-large $0.12, voyage-4 $0.06, voyage-4-lite $0.02, first 200M tokens free; voyage-context-4 $0.12. — [Voyage pricing](https://docs.voyageai.com/docs/pricing), [usagepricing.com](https://usagepricing.com/blueprint/voyage-ai)
- OpenAI text-embedding-3-small $0.02/1M (batch $0.01). — [OpenAI](https://developers.openai.com/api/docs/models/text-embedding-3-small)
- pgvector: HNSW has a better speed-recall trade-off than IVFFlat but slower builds and more memory; HNSW needs no training data, IVFFlat should be built after data exists (too little data -> missing results). HNSW indexable dims: vector up to 2,000, halfvec up to 4,000. `hnsw.ef_search` default 40. Iterative scans exist for filtered queries. — [pgvector README](https://github.com/pgvector/pgvector)

### Inferences
- Corpus maths: one book's derived notes are maybe 30-80k tokens, so even 12 books is plausibly 400k-1M tokens of notes. Whole-corpus stuffing fits Haiku-class 200k windows for 1-3 books only, not 12 (token counts are my estimate, measure them).
- For a corpus this small (tens of thousands of chunks at most), HNSW or even no ANN index (exact scan) is fine on Neon. Use HNSW with cosine; do not bother tuning.
- Cheapest sensible embedding: text-embedding-3-small or voyage-4-lite. Embedding the whole corpus costs cents, so price is not a decision factor; quality on your own golden set is.
- Contextual chunk prefixes are cheap here (hundreds of thousands of tokens once) and a good "named technique" to implement and measure, but only keep it if it wins on your golden set.
- Copyright constraint: store only your own explanations, terms, page refs. Index those, not book text. This also makes the corpus smaller.

### Gaps
- Gemini embedding current price: Google pricing page fetched but not parseable via search; third-party trackers conflicted. Check ai.google.dev/gemini-api/docs/pricing.
- No primary source found on query rewriting best practice or chunking-size benchmarks for 2026; omitted rather than guessed.
- Neon-specific pgvector index limits not verified.

## 2. Where RAG is and is not justified in this app

### Takeaway
Honest answer: RAG over a single book's notes is resume padding (stuff it in context with caching). It becomes justified at ~12 books of notes, and most justified for per-user memory (past sessions and mistakes), which is dynamic, per-user and cannot be cached.

### Cited Findings
- (Same evidence as above.) Anthropic's 200k-token rule, the long-context study, and the caching-requires-shared-context caveat decide the line.

### Inferences
Justified:
1. Cross-book concept retrieval for the reviewer once several books are in (reviewer cites "DDIA ch.5 p.xx, AI Eng ch.x"). Genuine need only when notes exceed the window or cost/latency of stuffing hurts. Start with a structured index (term table, chapter->concept map) plus an agentic tool `search_notes(query)` backed by hybrid search; that is also the "agentic retrieval + MCP" story.
2. Retrieval over the user's own past submissions and recurring mistakes ("you made this error in chapter 5"). Per-user, changing, cannot be prompt-cached, small per user. Best justified use. Even here, a SQL query on tagged error categories may beat vectors; use vectors only for free-text similarity.
Not justified (be explicit in the README):
3. RAG over reference solutions for one problem: a problem's reference solution is small and known; pass it directly by problem ID. Retrieval adds failure modes for no gain.
4. RAG over a single book (DDIA alone) while it fits in context.
5. Do not index book text at all; it must stay local.
Portfolio framing: write an ADR "RAG vs long context" with a measured crossover (recall@k and answer quality versus corpus size). Showing you decided not to use RAG until data justified it is more credible than always using it.

### Gaps
- No empirical numbers for this app's note sizes; measure token counts per chapter.

## 3. RAG evaluation

### Takeaway
Evaluate retrieval and generation separately; start with retrieval IR metrics on a synthetic query-to-chunk dataset, then add binary groundedness/citation checks.

### Cited Findings
- Hamel Husain: "Start with retrieval evaluation." Retrieval is a search problem; use Recall@k, Precision@k, MRR. Build the dataset synthetically by extracting key facts from corpus docs and generating questions they answer, which gives query-document pairs without manual annotation. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Ragas RAG metrics: Context Precision, Context Recall, Context Entities Recall, Noise Sensitivity, Response Relevancy, Faithfulness; plus agent metrics Tool Call Accuracy, Tool Call F1, Agent Goal Accuracy, Topic Adherence. — [Ragas docs](https://docs.ragas.io/en/stable/concepts/metrics/available_metrics/)
- Hamel on synthetic data: don't prompt "give me test queries" unstructured; define dimensions, make tuples (cross-product-then-filter or direct LLM), run through the real system. ~100 diverse traces is a useful starting pool; annotate at least 30 yourself. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Hamel: generic similarity metrics (BERTScore, ROUGE, cosine) are not useful for LLM outputs in most apps; use error analysis and binary checks. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Frameworks named in the brief (promptfoo, DeepEval, TruLens, Braintrust, Langfuse datasets): confirmed to exist via search for promptfoo, Braintrust and Langfuse CI pages only; I did not read DeepEval or TruLens docs.

### Inferences
- Golden set for this project: 40-60 queries. Each is a (query or learner submission, expected concept IDs/page refs). Seed by generating questions from your own chapter notes, then hand-verify. Metrics: recall@5/@20, MRR, nDCG@10 optional. Compare four configs in one table: vector only, BM25 only, hybrid RRF, hybrid + contextual + rerank. That table is a strong portfolio artefact.
- Generation: binary checks per review (cites a real page ref that exists in the corpus = code check; claim supported by retrieved note = LLM judge; no invented concept = code check against term list). Citation accuracy is cheaply code-checkable because you own the page-ref table.
- Ragas is fine for faithfulness/context recall quickly, but writing your own binary judges and validating them (section 4) is more credible.

### Gaps
- No verified guidance on minimum golden-set size for retrieval specifically; the 40-60 figure is my judgement.

## 4. LLM-as-judge best practice

### Takeaway
Use binary, decomposed rubrics with a written critique, validate each judge against your own human labels using TPR/TNR (and kappa), keep a held-out test set, and use a different model family from the generator.

### Cited Findings
- Binary pass/fail beats 1-5 Likert: adjacent points are subjective, need larger samples, annotators default to the middle. Track progress with sub-component binary checks ("4 of 5 expected facts included"). — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Validate a judge against human labels: split labelled data into train (few-shot examples in prompt), dev (tune prompt), untouched test (final check). Report TPR (catches failures) and TNR (false alarms). — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Raw agreement is misleading: a judge that always says Pass scores 95% agreement when 5% of cases fail. — [Hamel guest post](https://newsletter.systemdesign.one/p/how-to-build-llm-judge) (via search summary)
- One domain expert as "benevolent dictator" is usually enough for annotation; use Cohen's kappa only when you have multiple annotators. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Biases (MT-Bench study, as summarised): position bias (claude-v1 biased ~70% of the time, gpt-3.5 ~50%, mostly favouring the first position); verbosity bias (>90% preference for padded longer answers); self-enhancement (GPT-4 +10% win rate for itself, claude-v1 +25%). — [Eugene Yan](https://eugeneyan.com/writing/llm-evaluators/)
- Pairwise comparison aligns better with humans for subjective criteria; direct scoring suits objective ones like faithfulness. Cohen's kappa is more discriminative than % agreement (llama-3-8b: 80% agreement but kappa 0.62). Kappa 0.41-0.60 = moderate, 0.21-0.40 = fair. Human-human kappa was 0.97 in one study, GPT-4 judge 0.84. — [Eugene Yan](https://eugeneyan.com/writing/llm-evaluators/)
- Panel of diverse smaller judges (PoLL) reduces intra-model bias and cost versus one big judge. — [Eugene Yan summarising arXiv 2404.18796](https://eugeneyan.com/writing/llm-evaluators/)
- Anthropic: combine code, model and human graders; read transcripts to validate graders; pass@k (at least one success) versus pass^k (all k succeed) for reliability. — [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents) (primary page found, details via secondary summaries)

### Inferences
- Setup for this app: Haiku generates the Socratic review; Gemini Flash-Lite grades. That already is different-family grading, which is the right default. Note Flash-Lite is a small judge, so measure its TPR/TNR rather than assume.
- Decompose the grade into ~8-12 binary checks per rubric (e.g. "identifies single point of failure", "justifies partitioning key", "states consistency trade-off", "numbers are within 10x of capacity estimate"). Put objective ones in code (simulator outputs, capacity maths).
- Label about 50-100 of your own graded submissions with a critique each (Hamel's guidance is 20-50 outputs for initial review, ~100 traces for failure discovery, 30+ self-annotated). Use ~30% as dev, the rest as untouched test. Report TPR/TNR and kappa per check. Honest note: with 50-100 labels the confidence intervals are wide; report them rather than hide them.
- Position bias only matters if you add pairwise (e.g. comparing user design to reference); then run both orders and count only consistent wins.
- Avoid Krippendorff's alpha unless you recruit more than two raters; a solo project has one human label source, so kappa between you-at-time-1 and you-at-time-2 or you versus judge is the realistic check.

### Gaps
- No source found giving a rigorous "how many labels is enough" figure; numbers above are practitioner heuristics (Hamel) plus my judgement.
- Did not retrieve Hamel's explicit per-judge label counts; his FAQ section "How many examples do I need" was indexed but only the code-eval part surfaced.

## 5. Eval-driven development, CI, tracing, agent evals

### Takeaway
Error analysis first, then a small golden set, then CI regression runs on every prompt change, with traces (OTel GenAI/Langfuse) feeding the next round of failure discovery.

### Cited Findings
- Minimum viable eval setup: ~30 minutes manually reviewing 20-50 outputs after significant changes; use notebooks, not infrastructure. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- CI evals guard known regressions; online monitoring finds failures and estimates their rate; run cheap checks on every trace and an expensive judge on a nightly sample. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Hamel: 70% pass rate may stress a system more usefully than 100%. — [Hamel FAQ via search summary](https://hamel.dev/blog/posts/evals-faq/)
- promptfoo GitHub Action (`promptfoo/promptfoo-action`) runs a before/after comparison on PRs touching prompt files and posts results to the PR; also `npx promptfoo eval` with JSON/HTML/JUnit output; cache and pin model versions. — [promptfoo docs](https://promptfoo.dev/docs/integrations/github-action), [CI/CD docs](https://promptfoo.dev/docs/integrations/ci-cd/) (action version tag varies in examples, verify)
- Langfuse accepts OTLP traces at `/api/public/otel` (HTTP, not gRPC) and maps GenAI attributes; `gen_ai.*` conventions are still experimental; prompt/response content capture is opt-in. — [Langfuse OTel docs](https://langfuse.com/docs/opentelemetry/overview)
- Agent/tool-call evals: test tool name, arguments, result and resulting state as separate checks; code assertions for objective behaviour; also test authorisation/preconditions. A transition-failure matrix (last good state x first failure) shows where agent failures cluster. — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Anthropic's agent eval post: transcript/trace is the full record of a trial; outcome is final environment state; grade outcome, read transcripts. — [Anthropic](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)

### Inferences
- Wire it as: promptfoo (or a plain vitest script) running golden set on PRs, failing on any drop in per-check TPR or retrieval recall beyond a threshold; Langfuse via OTel (Vercel AI SDK emits OTel spans) for per-call cost, latency, tokens; Langfuse dataset runs for the offline table.
- Cost/latency per eval: log tokens x price per run and show "full eval costs $X and takes Y seconds" in the README. That hits the "cost control" recruiter checkbox.
- Agent eval for the reviewer-with-tools: assert it called `search_notes` before citing, that cited page refs exist, and that it did not call the tool for a problem whose reference is already in the prompt.

### Gaps
- Exact version of OTel GenAI semconv that is current as of Dec 2026 not verified (only v1.40.0 Feb 2026 reported by a third-party post).
- DeepEval, TruLens not compared; no cost/benefit data.

## 6. The single most convincing portfolio eval artefact

### Takeaway
Practitioner writing converges on: evidence of error analysis on real traces leading to custom binary evals, and a judge validated against human labels with TPR/TNR. A committed, reproducible eval report with that evidence beats framework wiring.

### Cited Findings
- Hamel and Shreya Shankar's teaching centres on error analysis of real traces and validating LLM judges against human labels rather than generic metrics; "start with error analysis, not infrastructure." — [Hamel FAQ](https://hamel.dev/blog/posts/evals-faq/)
- Eugene Yan: kappa against human labels, and comparison to simple baselines (a "contains" baseline beat half the judges on a fuzzy-match task), is how to assess evaluators. — [Eugene Yan](https://eugeneyan.com/writing/llm-evaluators/)
- I found no source that explicitly says "the single most convincing portfolio artefact is X". The statement below is an inference.

### Inferences
Concrete artefact for the repo: `evals/REPORT.md` containing (1) failure taxonomy from reading ~100 real or synthetic review traces, (2) per-check judge TPR/TNR/kappa on a held-out set with confidence intervals, (3) a retrieval ablation table (vector, BM25, hybrid, +contextual, +rerank) with recall@k, MRR, (4) the CI badge/run showing a deliberately broken prompt being caught, (5) cost and latency per eval run, (6) a "where I chose not to use RAG" ADR. One regression the eval caught and the fix is the best story.

### Gaps
- No recruiter-side primary source on what 2027 AI-engineering hiring screens look for; the recruiter keywords (RAG, evals, agents, MCP, cost, observability) are from the brief, not verified.
