# GH-7: Chapter 1 content: LLM chain scenario and explainer prose

Milestone M1 (chapter 1 slice, core logic). Lane B.

Scenario `ddia-1e.1.llm-latency-budget`: a p99 latency budget for an assistant that chains three model calls. Same files as GH-6, three reference solutions (sequential chain, parallelised where independent, streaming plus a smaller model for one step). Explainer prose `content/ddia-1e/ch01/explainer.mdx` with placeholders `<Diagram id="load-parameters" />`, `<Diagram id="percentiles" />`, `<Diagram id="fanout" />`, plus the data each diagram needs in `content/ddia-1e/ch01/diagrams.json` (numbers only; the UI lane draws them).
Acceptance: as GH-6; mdx has the three placeholders.

Verify: `pnpm vitest run src/content`
