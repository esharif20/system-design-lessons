// Ask the book (owner only, ADR 0006 and 0008): retrieve passages for a question and answer from them
// alone, every sentence citing the passages it rests on. When retrieval is weak the answer is "not in
// the book" and no model is called. Passages go back to the owner only and never into logs: errors are
// logged by name and status, never with the request (an AI SDK error carries the prompt).
import { generateText, Output, type LanguageModel } from "ai";
import { z } from "zod";
import { isOwner, type SessionUser } from "@/src/auth";
import { ApiFailure, errorResponse, parseBody } from "@/src/auth/errors";
import { withBudget, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, worstCaseMicros, type Usage } from "@/src/budget/prices";
import type { Db } from "@/src/db";
import { CONTEXT_MODEL } from "./context";
import { createRetriever } from "./store";
import type { Hit } from "./types";

export const ASK_MODEL = CONTEXT_MODEL; // Claude Haiku
export const ASK_EMBED_MODEL = "gemini-embedding-2-online";
export const ASK_K = 6;
const MAX_OUTPUT = 700;
// Below this cosine similarity, with no keyword match either, the book is taken not to cover the
// question. A first guess for gemini-embedding-2; lane s's retrieval evals should tune it.
export const MIN_COSINE = 0.55;

export const AskRequest = z.object({
  question: z.string().trim().min(1).max(500),
  book: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).default("ddia-1e"),
  chapter: z.number().int().min(1).optional(),
});
export type AskRequest = z.infer<typeof AskRequest>;
export type AskSentence = { text: string; cites: string[] }; // chunk ids from hits
export type AskResponse = { notInBook: boolean; sentences: AskSentence[]; hits: Hit[] };

export type AskDeps = LedgerDeps & {
  ragDb: Db; // where book_chunk lives (src/rag/db.ts); the ledger uses `db`
  model: LanguageModel;
  embedQuery: (query: string) => Promise<{ vector: number[]; tokens: number | undefined }>;
};

const Answer = z.object({
  notInBook: z.boolean(),
  sentences: z.array(z.object({ text: z.string(), cites: z.array(z.string()) })),
});

const INSTRUCTIONS =
  "You answer questions about a technical book using only the passages given. " +
  "Write a short answer of one to six sentences. Every sentence must cite, in `cites`, the ids of the passages that support it. " +
  "Do not use outside knowledge. If the passages do not answer the question, set notInBook to true and return no sentences.";

const NOT_IN_BOOK: AskResponse = { notInBook: true, sentences: [], hits: [] };

const safeLog = (what: string, e: unknown) => {
  const err = e as { name?: string; statusCode?: number };
  console.error(`${what} failed: ${err?.name ?? "error"}${err?.statusCode ? ` ${err.statusCode}` : ""}`);
};

export async function askBook(deps: AskDeps, who: { userId: string; owner: boolean }, req: AskRequest): Promise<AskResponse> {
  // One query embedding, reused by the vector and hybrid searches.
  const vector = await withBudget(
    deps,
    { userId: who.userId, owner: who.owner, purpose: "ask", model: ASK_EMBED_MODEL, worstCaseMicros: worstCaseMicros(ASK_EMBED_MODEL, { promptTokens: approxTokens(req.question) + 20, maxOutputTokens: 0 }) },
    async (track) => {
      try {
        const r = await deps.embedQuery(req.question);
        if (Number.isFinite(r.tokens)) track({ inputTokens: r.tokens!, outputTokens: 0 });
        return r.vector;
      } catch (e) {
        safeLog("query embedding", e);
        throw new ApiFailure("upstream_error", "The search didn't answer. Try again in a moment.");
      }
    },
  );
  const retriever = createRetriever(deps.ragDb, async () => vector);
  const scope = { book: req.book, chapter: req.chapter };
  const [kw, vec] = await Promise.all([retriever.retrieve(req.question, { ...scope, mode: "keyword", k: 1 }), retriever.retrieve(req.question, { ...scope, mode: "vector", k: 1 })]);
  if (kw.length === 0 && (vec[0]?.score ?? 0) < MIN_COSINE) return NOT_IN_BOOK;
  const hits = await retriever.retrieve(req.question, { ...scope, k: ASK_K });
  if (hits.length === 0) return NOT_IN_BOOK;

  const prompt =
    hits.map((h) => `<passage id="${h.id}" section="${h.section}" chapter="${h.chapter}">\n${h.text}\n</passage>`).join("\n\n") +
    `\n\nQuestion: ${req.question}`;
  const answer = await withBudget(
    deps,
    { userId: who.userId, owner: who.owner, purpose: "ask", model: ASK_MODEL, worstCaseMicros: worstCaseMicros(ASK_MODEL, { promptTokens: approxTokens(INSTRUCTIONS + prompt) + 500, maxOutputTokens: MAX_OUTPUT }) },
    async (track) => {
      try {
        const r = await generateText({ model: deps.model, instructions: INSTRUCTIONS, prompt, output: Output.object({ schema: Answer }), maxOutputTokens: MAX_OUTPUT, maxRetries: 1 });
        track(r.usage as Usage);
        return r.output;
      } catch (e) {
        const usage = (e as { usage?: Usage }).usage;
        if (usage) track(usage);
        safeLog("ask model", e);
        throw new ApiFailure("upstream_error", "The model didn't answer. Try again in a moment.");
      }
    },
  );

  // Only citations of passages that were given count; a sentence left without one is dropped.
  const ids = new Set(hits.map((h) => h.id));
  const sentences = answer.notInBook
    ? []
    : answer.sentences.map((s) => ({ text: s.text.trim(), cites: [...new Set(s.cites.filter((c) => ids.has(c)))] })).filter((s) => s.text && s.cites.length);
  if (sentences.length === 0) return NOT_IN_BOOK;
  const cited = new Set(sentences.flatMap((s) => s.cites));
  return { notInBook: false, sentences, hits: hits.filter((h) => cited.has(h.id)) };
}

export type AskCtx = { getUser: (h: Headers) => Promise<SessionUser | null>; deps: () => Promise<AskDeps>; ownerGithubId?: string };

// POST /api/ask. Owner only, whatever AI_ACCESS says: passages are never served to anyone else.
export async function askRoute(req: Request, ctx: AskCtx): Promise<Response> {
  try {
    const user = await ctx.getUser(req.headers);
    if (!user) throw new ApiFailure("auth_required", "Sign in with GitHub to ask the book.");
    if (!isOwner(user, ctx.ownerGithubId ?? process.env.OWNER_GITHUB_ID)) throw new ApiFailure("owner_only", "Ask the book is for the site owner only.");
    const body = await parseBody(req, AskRequest);
    return Response.json(await askBook(await ctx.deps(), { userId: user.id, owner: true }, body));
  } catch (e) {
    if (e instanceof ApiFailure) return errorResponse(e);
    safeLog("ask", e);
    return errorResponse(new ApiFailure("internal", "Something went wrong."));
  }
}
