// `pnpm rag:cite` (GH-33): check every claim in content/** against the book index. For each claim:
// hybrid retrieval in its chapter plus the cited section's passages, then Claude Haiku judges whether
// the passages support it; the verdict itself is decided in code (verdict.ts).
// Prints claim id, file, step, verdict, cited section and supporting PDF pages. Never a passage, and
// never the claim text (ADR 0008). The judge's answers are cached by a hash of the claim's words and
// its evidence ids, and verdicts are decided from them afresh on every run: unchanged content and a
// change to the rules both cost nothing.
import { createHash } from "node:crypto";
import { generateText, NoObjectGeneratedError, NoOutputGeneratedError, Output, type LanguageModel } from "ai";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { admitIngest, recordIngest, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, costMicros, type Usage } from "@/src/budget/prices";
import type { Db } from "@/src/db";
import { bookChunk } from "@/src/db/schema";
import { CONTEXT_MODEL } from "../context";
import { passageXml, UNTRUSTED_RULE } from "../passage";
import { createRetriever } from "../store";
import type { Hit } from "../types";
import type { Claim } from "./extract";
import { decide, FAILING, sameSection, sectionKey, type Judgement, type Verdict } from "./verdict";

export const JUDGE_MODEL = CONTEXT_MODEL;
const QUERY_EMBED_MODEL = "gemini-embedding-2-online";
const TOP = 5; // best hybrid hits in the chapter
const POOL = 20; // hybrid hits searched for passages of the cited section
const FROM_SECTION = 3;
const MAX_OUTPUT = 400;
// Answers for a borderline claim. Haiku 5.5 takes no temperature, so stability comes from this
// majority and from the cache, which keeps every answer for the next run.
const VOTES = 3;
// Haiku otherwise spends the whole output budget reasoning and never answers (finish "length").
const NO_THINKING = { anthropic: { thinking: { type: "disabled" as const } } };
const PROMPT_VERSION = "2"; // 2: the cache holds judgements, not verdicts
const GBP_TO_USD = 1.27;

export const JUDGE_INSTRUCTIONS =
  "You check claims written for a course against passages from a technical book. " +
  UNTRUSTED_RULE +
  " " +
  "Set factual to false only when the claim makes no statement about systems, data or the book (it only narrates a diagram or speaks to the learner). " +
  "Set supported to true when the passages state or clearly imply the claim; the claim is a paraphrase, so wording may differ. N stands for a number filled in elsewhere: ignore it. " +
  "List in supportingIds the ids of the passages that support it. " +
  "Set numbersMatch to false if any figure in the claim disagrees with the passages beyond rounding, true if they all agree, null if the claim has no figures.";

const JudgeSchema = z.object({ factual: z.boolean(), supported: z.boolean(), supportingIds: z.array(z.string()), numbersMatch: z.boolean().nullable() });


export type CiteDeps = LedgerDeps & {
  print: (line: string) => void;
  embedQuery: (q: string) => Promise<{ vector: number[]; tokens?: number }>;
  model: LanguageModel;
  cache?: { load: () => Promise<Record<string, Judgement | Judgement[]>>; save: (c: Record<string, Judgement | Judgement[]>) => Promise<void> };
};
// `pages`: print PDF pages next to each verdict. Off by default and forced off in CI, whose logs are
// public (ADR 0008: pages are an internal index, never shown); the owner's local run may ask for them.
export type CiteOpts = { book: string; claims: Claim[]; yes: boolean; maxGbp: number; pages?: boolean };
export type CiteRow = { claim: Claim; verdict: Verdict; pages: number[]; cached: boolean; why?: string };
export type CiteResult = { status: "estimated" | "done"; rows: CiteRow[]; failures: CiteRow[]; estimateMicros: number; spentMicros: number };

type Range = { pageStart: number; pageEnd: number };
async function sectionRanges(db: Db, book: string): Promise<Map<number, Map<string, Range>>> {
  const rows = await db
    .select({ chapter: bookChunk.chapter, section: bookChunk.section, s: sql<number>`min(${bookChunk.pageStart})::int`, e: sql<number>`max(${bookChunk.pageEnd})::int` })
    .from(bookChunk)
    .where(eq(bookChunk.book, book))
    .groupBy(bookChunk.chapter, bookChunk.section);
  const out = new Map<number, Map<string, Range>>();
  for (const row of rows) {
    if (!out.has(row.chapter)) out.set(row.chapter, new Map());
    out.get(row.chapter)!.set(sectionKey(row.section), { pageStart: row.s, pageEnd: row.e });
  }
  return out;
}

async function sectionPassages(db: Db, book: string, chapter: number, section: string): Promise<Hit[]> {
  const rows = await db
    .select({ id: bookChunk.id, section: bookChunk.section, pageStart: bookChunk.pageStart, pageEnd: bookChunk.pageEnd, text: bookChunk.text })
    .from(bookChunk)
    .where(and(eq(bookChunk.book, book), eq(bookChunk.chapter, chapter)))
    .orderBy(bookChunk.id);
  return rows
    .filter((x) => sameSection(sectionKey(x.section), sectionKey(section)))
    .slice(0, FROM_SECTION)
    .map((x, i) => ({ ...x, book, chapter, score: 0, rank: i + 1 }));
}

export function judgePrompt(claim: Claim, passages: Hit[]): string {
  return (
    passages.map((h) => passageXml({ id: h.id, section: h.section, text: h.text })).join("\n\n") +
    `\n\nClaim${claim.kind === "number" ? " (figures)" : ""}:\n${claim.text}`
  );
}

const cacheKey = (claim: Claim, ids: string[]) =>
  // The ref is not in the key: it only feeds the rules, which run on every claim each time.
  createHash("sha256").update(JSON.stringify([PROMPT_VERSION, JUDGE_MODEL, claim.id, claim.kind, claim.text, [...ids].sort()])).digest("hex").slice(0, 32);

export async function runCite(deps: CiteDeps, opts: CiteOpts): Promise<CiteResult> {
  // Upper bound: every claim judged with its evidence (about 600 tokens a passage) and a query embedding.
  const perClaim = (c: Claim) =>
    costMicros(JUDGE_MODEL, [{ inputTokens: approxTokens(JUDGE_INSTRUCTIONS + c.text) + (TOP + FROM_SECTION) * 600, outputTokens: MAX_OUTPUT }]) +
    costMicros(QUERY_EMBED_MODEL, [{ inputTokens: approxTokens(c.text) + 20, outputTokens: 0 }]);
  const estimate = opts.claims.filter((c) => !c.ours).reduce((s, c) => s + perClaim(c) * VOTES, 0);
  const capMicros = Math.floor(opts.maxGbp * GBP_TO_USD * 1_000_000);
  deps.print(`${opts.book}: ${opts.claims.length} claims; estimate (upper, before the cache) ${(estimate / GBP_TO_USD / 10_000).toFixed(1)}p; cap ${(capMicros / GBP_TO_USD / 10_000).toFixed(0)}p`);
  if (!opts.yes) {
    for (const n of [...new Set(opts.claims.map((c) => c.chapter))].sort((a, b) => a - b)) {
      const of = opts.claims.filter((c) => c.chapter === n);
      const problems = of.filter((c) => c.id.startsWith("problem:"));
      const ours = (xs: Claim[]) => xs.filter((c) => c.ours).length;
      deps.print(`chapter ${n}: ${of.length} claims, ${ours(of)} ours; from problems ${problems.length}, ${ours(problems)} ours`);
    }
    deps.print("nothing spent: run again with --yes");
    return { status: "estimated", rows: [], failures: [], estimateMicros: estimate, spentMicros: 0 };
  }
  if (estimate > capMicros) throw new Error(`estimate is over the cap: raise --max-gbp or check fewer claims`);
  await admitIngest(deps, { userId: null, worstCaseMicros: estimate });

  const cache = (await deps.cache?.load()) ?? {};
  const ranges = await sectionRanges(deps.db, opts.book);
  const embedUsage: Usage[] = [];
  const judgeUsage: Usage[] = [];
  const retriever = createRetriever(deps.db, async (q) => {
    const r = await deps.embedQuery(q);
    embedUsage.push({ inputTokens: Number.isFinite(r.tokens) ? r.tokens! : approxTokens(q) + 20, outputTokens: 0 });
    return r.vector;
  });
  // Two tries: an answer that does not parse is asked again once. Usage is counted either way.
  const judge = async (claim: Claim, evidence: Hit[]): Promise<Judgement | string> => {
    let why = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await generateText({ model: deps.model, instructions: JUDGE_INSTRUCTIONS, prompt: judgePrompt(claim, evidence), output: Output.object({ schema: JudgeSchema }), maxOutputTokens: MAX_OUTPUT, maxRetries: 2, providerOptions: NO_THINKING });
        judgeUsage.push(r.usage as Usage);
        try {
          return r.output as Judgement;
        } catch (e) {
          if (!NoOutputGeneratedError.isInstance(e)) throw e;
          why = `no output, finish ${r.finishReason}, answer ${r.text.length} chars, parts ${r.content.map((c) => c.type).join("+") || "none"}`;
          continue;
        }
      } catch (e) {
        if (!NoObjectGeneratedError.isInstance(e) && !NoOutputGeneratedError.isInstance(e)) throw e;
        // The kind, finish reason and length only: the answer may quote the passages.
        const x = e as { finishReason?: string; text?: string };
        why = `${NoObjectGeneratedError.isInstance(e) ? "no object" : "no output"}, finish ${x.finishReason ?? "unknown"}, answer ${x.text?.length ?? 0} chars`;
        judgeUsage.push(((e as { usage?: Usage }).usage as Usage | undefined) ?? { inputTokens: approxTokens(JUDGE_INSTRUCTIONS + judgePrompt(claim, evidence)), outputTokens: MAX_OUTPUT });
      }
    }
    return why;
  };
  const rows: CiteRow[] = [];
  let spent = 0;
  try {
    for (const claim of opts.claims) {
      if (claim.ours) {
        rows.push({ claim, verdict: "ours", pages: [], cached: false });
        continue;
      }
      const pool = await retriever.retrieve(claim.text, { book: opts.book, chapter: claim.chapter, k: POOL });
      const cited = claim.ref?.section ? sectionKey(claim.ref.section) : undefined;
      let fromSection = cited ? pool.filter((h) => sameSection(sectionKey(h.section), cited)).slice(0, FROM_SECTION) : [];
      if (cited && fromSection.length === 0) fromSection = await sectionPassages(deps.db, opts.book, claim.chapter, claim.ref!.section!);
      const evidence = [...new Map([...pool.slice(0, TOP), ...fromSection].map((h) => [h.id, h])).values()];
      const key = cacheKey(claim, evidence.map((h) => h.id));
      const sections = ranges.get(claim.chapter) ?? new Map();
      const hit = cache[key];
      const votes: Judgement[] = hit === undefined ? [] : Array.isArray(hit) ? [...hit] : [hit]; // a single answer is the old format
      const fresh = votes.length === 0;
      if (fresh) {
        const first = await judge(claim, evidence);
        if (typeof first === "string") {
          rows.push({ claim, verdict: "unjudged", pages: [], cached: false, why: first }); // not cached: try again next run
          continue;
        }
        votes.push(first);
      }
      // A failing first answer is borderline: two more answers, and the majority decides.
      let extra = 0; // at most VOTES extra calls, so one unusable answer can be replaced
      while (FAILING.includes(decide(claim, votes[0], evidence, sections).verdict) && votes.length < VOTES && extra < VOTES) {
        extra++;
        const more = await judge(claim, evidence);
        if (typeof more !== "string") votes.push(more);
      }
      cache[key] = votes;
      rows.push({ claim, ...majority(votes.map((v) => decide(claim, v, evidence, sections))), cached: !fresh && extra === 0 });
    }
  } finally {
    // Whatever was spent is recorded, even when a call fails part way.
    if (embedUsage.length) spent += (await recordIngest(deps, { userId: null, purpose: "eval", model: QUERY_EMBED_MODEL, usage: embedUsage })).costMicros;
    if (judgeUsage.length) spent += (await recordIngest(deps, { userId: null, purpose: "eval", model: JUDGE_MODEL, usage: judgeUsage })).costMicros;
    await deps.cache?.save(cache);
    deps.print(`spent ${(spent / GBP_TO_USD / 10_000).toFixed(2)}p (${judgeUsage.length} judged, ${rows.filter((x) => x.cached).length} cached)`);
  }
  for (const row of rows) deps.print(citeLine(row, opts.pages === true));
  const failures = rows.filter((x) => FAILING.includes(x.verdict));
  deps.print(`${rows.length} claims: ${failures.length} failing`);
  return { status: "done", rows, failures, estimateMicros: estimate, spentMicros: spent };
}

// The most common verdict; a tie goes to the first answer's.
export function majority(decided: { verdict: Verdict; pages: number[] }[]): { verdict: Verdict; pages: number[] } {
  const count = (v: Verdict) => decided.filter((d) => d.verdict === v).length;
  return decided.reduce((best, d) => (count(d.verdict) > count(best.verdict) ? d : best), decided[0]);
}

export function citeLine({ claim, verdict, pages, why }: CiteRow, showPages = false): string {
  const where = [claim.file, claim.step ? `step ${claim.step}` : ""].filter(Boolean).join(" ");
  const section = claim.ref?.section ? `cites "${claim.ref.section}"${showPages && claim.ref.page ? ` p${claim.ref.page}` : ""}` : "no section";
  const found = showPages && pages.length ? `support pp. ${pages.join(",")}` : "";
  return [verdict.padEnd(13), claim.id, where, section, found, why ? `why: ${why}` : ""].filter(Boolean).join("  ");
}
