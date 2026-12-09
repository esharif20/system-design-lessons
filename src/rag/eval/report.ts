// evals/REPORT.md: the score table, one decision line per pipeline step, and each question's rank
// per arm. Ids, numbers and pass or fail only: no question text, no passages (ADR 0008).
import { ARMS, type Arm } from "./run";
import type { ArmScore } from "./metrics";

// On 50 questions, one question moved from rank 1 to rank 2 changes MRR by 0.01: smaller gaps are noise.
const NOISE_MRR = 0.02;
const INGEST_DECISION = "Decided 9 December 2026: `rag:ingest` writes them only with `--context` (ADR 0006 amendment).";
const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

// A step stays when it improves recall@5, or ties it and improves MRR (ADR 0006).
const beats = (a: ArmScore, b: ArmScore) => a.recall5 > b.recall5 || (a.recall5 === b.recall5 && a.mrr > b.mrr);

export function decisions(s: Partial<Record<Arm, ArmScore>>): string[] {
  const out: string[] = [];
  const { keyword, vector, hybrid } = s;
  const noCtx = s["hybrid-no-context"];
  const fs = s["file-search"];
  if (hybrid && keyword && vector) {
    const best = beats(keyword, vector) ? "keyword" : "vector";
    const single = best === "keyword" ? keyword : vector;
    out.push(beats(hybrid, single) || (hybrid.recall5 === single.recall5 && hybrid.mrr === single.mrr) ? `Hybrid fusion (RRF): keep. It matches or beats ${best} alone.` : `Hybrid fusion (RRF): review. ${best} alone scores higher.`);
  }
  if (hybrid && noCtx) {
    const close = hybrid.recall5 === noCtx.recall5 && Math.abs(hybrid.mrr - noCtx.mrr) < NOISE_MRR;
    out.push(
      close
        ? `Context sentences: no measurable gain on this set (recall@5 ${pct(hybrid.recall5)} vs ${pct(noCtx.recall5)}, MRR ${hybrid.mrr.toFixed(3)} vs ${noCtx.mrr.toFixed(3)}). ADR 0006 keeps a step only if it improves recall@k, so they go; the ones for this book are already paid for. ${INGEST_DECISION}`
        : beats(hybrid, noCtx)
          ? "Context sentences: keep. Hybrid with them beats hybrid without."
          : `Context sentences: drop or rework. They do not improve recall@5 or MRR. ${INGEST_DECISION}`,
    );
  }
  if (hybrid && fs) {
    out.push(
      beats(hybrid, fs)
        ? `Managed baseline: our hybrid pipeline beats Gemini File Search (recall@5 ${pct(hybrid.recall5)} vs ${pct(fs.recall5)}). Keep our pipeline.`
        : `Managed baseline: Gemini File Search matches or beats our hybrid pipeline (recall@5 ${pct(fs.recall5)} vs ${pct(hybrid.recall5)}). Review whether the pipeline earns its keep.`,
    );
  }
  out.push("Reranker: not added. ADR 0006 adds one only if it wins on this set; none has been tried.");
  return out;
}

export function renderReport(s: Partial<Record<Arm, ArmScore>>, meta: { book: string; date: string; questions: { id: string; chapter: number }[] }): string {
  const arms = ARMS.filter((a) => s[a]);
  const lines = [
    "# Retrieval evals",
    "",
    `Book ${meta.book}, ${meta.questions.length} questions (evals/rag/questions.json), run ${meta.date} with \`pnpm rag:eval\`.`,
    "A hit is relevant when its PDF pages overlap the question's answer pages. Recall@k is the share of questions with a relevant hit in the top k; MRR is over the top 10.",
    "File Search is ranked by the pages its answer cites, because its API does not return the ranked chunks; that is a looser measure than ours.",
    "",
    "| Arm | Recall@1 | Recall@5 | Recall@10 | MRR@10 |",
    "| --- | ---: | ---: | ---: | ---: |",
    ...arms.map((a) => `| ${a} | ${pct(s[a]!.recall1)} | ${pct(s[a]!.recall5)} | ${pct(s[a]!.recall10)} | ${s[a]!.mrr.toFixed(3)} |`),
    "",
    "## Decisions",
    "",
    ...decisions(s).map((d) => `- ${d}`),
    "",
    "## Rank of the first relevant hit per question (- is a miss in the top 10)",
    "",
    `| Question | Chapter | ${arms.join(" | ")} |`,
    `| --- | ---: | ${arms.map(() => "---:").join(" | ")} |`,
    ...meta.questions.map((q) => `| ${q.id} | ${q.chapter} | ${arms.map((a) => s[a]!.ranks[q.id] ?? "-").join(" | ")} |`),
    "",
  ];
  return lines.join("\n");
}
