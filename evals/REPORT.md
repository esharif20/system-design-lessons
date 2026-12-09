# Retrieval evals

Book ddia-1e, 50 questions (evals/rag/questions.json), run 2026-12-09 with `pnpm rag:eval`.
A hit is relevant when its PDF pages overlap the question's answer pages. Recall@k is the share of questions with a relevant hit in the top k; MRR is over the top 10.
File Search is ranked by the pages its answer cites, because its API does not return the ranked chunks; that is a looser measure than ours.

| Arm | Recall@1 | Recall@5 | Recall@10 | MRR@10 |
| --- | ---: | ---: | ---: | ---: |
| keyword | 74% | 98% | 98% | 0.834 |
| vector | 90% | 98% | 100% | 0.939 |
| hybrid | 86% | 100% | 100% | 0.920 |
| hybrid-no-context | 86% | 100% | 100% | 0.925 |
| file-search | 74% | 92% | 92% | 0.813 |

## Decisions

- Hybrid fusion (RRF): keep. It matches or beats vector alone.
- Context sentences: no measurable gain on this set (recall@5 100% vs 100%, MRR 0.920 vs 0.925). ADR 0006 keeps a step only if it improves recall@k, so they go; the ones for this book are already paid for. Decided 9 December 2026: `rag:ingest` writes them only with `--context` (ADR 0006 amendment).
- Managed baseline: our hybrid pipeline beats Gemini File Search (recall@5 100% vs 92%). Keep our pipeline.
- Reranker: not added. ADR 0006 adds one only if it wins on this set; none has been tried.

## Rank of the first relevant hit per question (- is a miss in the top 10)

| Question | Chapter | keyword | vector | hybrid | hybrid-no-context | file-search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| q01 | 1 | 1 | 1 | 1 | 1 | 1 |
| q02 | 1 | - | 1 | 3 | 2 | 1 |
| q03 | 1 | 1 | 1 | 1 | 1 | 1 |
| q04 | 1 | 1 | 1 | 1 | 1 | - |
| q05 | 1 | 1 | 1 | 1 | 1 | 1 |
| q06 | 1 | 2 | 1 | 1 | 1 | - |
| q07 | 1 | 1 | 1 | 1 | 1 | 2 |
| q08 | 1 | 1 | 1 | 1 | 1 | 1 |
| q09 | 1 | 1 | 1 | 1 | 1 | 1 |
| q10 | 1 | 4 | 1 | 2 | 2 | 1 |
| q11 | 1 | 1 | 10 | 2 | 4 | - |
| q12 | 1 | 1 | 1 | 1 | 1 | 1 |
| q13 | 2 | 1 | 1 | 1 | 1 | 1 |
| q14 | 2 | 1 | 1 | 1 | 1 | 1 |
| q15 | 2 | 1 | 1 | 1 | 1 | 4 |
| q16 | 2 | 1 | 1 | 1 | 1 | 1 |
| q17 | 3 | 1 | 1 | 1 | 1 | 2 |
| q18 | 3 | 2 | 2 | 1 | 1 | 2 |
| q19 | 3 | 1 | 1 | 1 | 1 | 1 |
| q20 | 3 | 1 | 1 | 1 | 1 | 1 |
| q21 | 4 | 1 | 1 | 1 | 1 | 2 |
| q22 | 4 | 1 | 1 | 1 | 1 | 1 |
| q23 | 4 | 1 | 1 | 1 | 1 | 1 |
| q24 | 5 | 1 | 1 | 1 | 1 | 4 |
| q25 | 5 | 1 | 1 | 1 | 1 | 1 |
| q26 | 5 | 1 | 1 | 1 | 1 | 1 |
| q27 | 5 | 1 | 1 | 1 | 1 | 1 |
| q28 | 6 | 3 | 1 | 1 | 2 | 1 |
| q29 | 6 | 3 | 1 | 1 | 1 | 1 |
| q30 | 6 | 1 | 1 | 1 | 1 | 1 |
| q31 | 6 | 1 | 1 | 1 | 1 | 3 |
| q32 | 7 | 2 | 2 | 2 | 2 | 1 |
| q33 | 7 | 1 | 1 | 1 | 1 | 1 |
| q34 | 7 | 1 | 1 | 1 | 1 | 1 |
| q35 | 7 | 2 | 2 | 1 | 1 | 2 |
| q36 | 8 | 2 | 1 | 2 | 1 | 1 |
| q37 | 8 | 5 | 1 | 3 | 2 | 1 |
| q38 | 8 | 1 | 1 | 1 | 1 | 1 |
| q39 | 8 | 1 | 1 | 1 | 1 | 1 |
| q40 | 9 | 1 | 1 | 1 | 1 | 1 |
| q41 | 9 | 1 | 1 | 1 | 1 | 1 |
| q42 | 9 | 1 | 1 | 1 | 1 | 1 |
| q43 | 9 | 2 | 1 | 1 | 1 | 1 |
| q44 | 10 | 3 | 1 | 1 | 1 | 3 |
| q45 | 10 | 1 | 1 | 1 | 1 | 1 |
| q46 | 10 | 1 | 1 | 1 | 1 | 1 |
| q47 | 11 | 1 | 1 | 1 | 1 | 1 |
| q48 | 11 | 1 | 1 | 1 | 1 | 1 |
| q49 | 12 | 1 | 1 | 1 | 1 | 1 |
| q50 | 12 | 4 | 3 | 3 | 2 | - |

## Weak-retrieval gate

Top vector score of the 50 eval questions against 20 off-topic ones (evals/rag/off-topic.json), from `pnpm rag:eval --gate`.
Suggested MIN_COSINE 0.608: blocks 0 in-book questions and lets 0 off-topic ones through. The code uses 0.600.
