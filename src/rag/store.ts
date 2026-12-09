// The book index in Postgres: write a book's chunks, and retrieve by keyword (full-text search),
// by vector (cosine on the halfvec embedding) or both fused by reciprocal rank (ADR 0006).
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/src/db";
import { bookChunk } from "@/src/db/schema";
import { RRF_K, type Chunk, type Hit, type RetrieveOpts, type Retriever } from "./types";

export const EMBED_DIMS = 768;
const DEFAULT_K = 8;
// Each list is cut at this many before fusion, so a hit ranked low in one list can still win by
// ranking high in the other.
const CANDIDATES = 50;

export type IndexedChunk = Chunk & { embedding: number[] };

// Replaces every chunk of the books given, in one transaction, so a failed ingest leaves the old
// index whole.
export async function replaceBook(db: Db, book: string, chunks: IndexedChunk[]): Promise<void> {
  for (const c of chunks) {
    if (c.book !== book) throw new Error(`chunk ${c.id} belongs to ${c.book}, not ${book}`);
    if (c.embedding.length !== EMBED_DIMS) throw new Error(`chunk ${c.id} has ${c.embedding.length} dimensions, not ${EMBED_DIMS}`);
  }
  await db.transaction(async (tx) => {
    await tx.delete(bookChunk).where(eq(bookChunk.book, book));
    for (let i = 0; i < chunks.length; i += 200) {
      await tx.insert(bookChunk).values(
        chunks.slice(i, i + 200).map((c) => ({
          id: c.id,
          book: c.book,
          chapter: c.chapter,
          section: c.section,
          pageStart: c.pageStart,
          pageEnd: c.pageEnd,
          printedPage: c.printedPage ?? null,
          text: c.text,
          context: c.context,
          embedding: c.embedding,
        })),
      );
    }
  });
}

// For a resumable ingest: what is stored for a book, keyed by chunk id.
export async function storedChunks(db: Db, book: string): Promise<Map<string, { text: string; section: string; context: string; embedded: boolean }>> {
  const rows = await db
    .select({ id: bookChunk.id, text: bookChunk.text, section: bookChunk.section, context: bookChunk.context, embedded: sql<boolean>`${bookChunk.embedding} is not null` })
    .from(bookChunk)
    .where(eq(bookChunk.book, book));
  return new Map(rows.map((r) => [r.id, { text: r.text, section: r.section, context: r.context, embedded: Boolean(r.embedded) }]));
}

// Writes one chunk with its context sentence and no embedding yet, replacing any row with its id.
export async function saveChunk(db: Db, c: Chunk): Promise<void> {
  const row = { book: c.book, chapter: c.chapter, section: c.section, pageStart: c.pageStart, pageEnd: c.pageEnd, printedPage: c.printedPage ?? null, text: c.text, context: c.context, embedding: null };
  await db.insert(bookChunk).values({ id: c.id, ...row }).onConflictDoUpdate({ target: bookChunk.id, set: row });
}

// Updates the stored rows' page data (the chunker may have improved) without touching sentences.
export async function savePages(db: Db, chunks: Omit<Chunk, "context">[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const c of chunks) {
      await tx.update(bookChunk).set({ chapter: c.chapter, pageStart: c.pageStart, pageEnd: c.pageEnd, printedPage: c.printedPage ?? null }).where(eq(bookChunk.id, c.id));
    }
  });
}

export async function saveEmbeddings(db: Db, rows: { id: string; embedding: number[] }[]): Promise<void> {
  for (const r of rows) if (r.embedding.length !== EMBED_DIMS) throw new Error(`chunk ${r.id} has ${r.embedding.length} dimensions, not ${EMBED_DIMS}`);
  await db.transaction(async (tx) => {
    for (const r of rows) await tx.update(bookChunk).set({ embedding: r.embedding }).where(eq(bookChunk.id, r.id));
  });
}

// Deletes a book's rows whose ids are not in `keep`: chunks the chunker no longer makes.
export async function pruneBook(db: Db, book: string, keep: string[]): Promise<number> {
  const keepSet = new Set(keep);
  const ids = [...(await storedChunks(db, book)).keys()].filter((id) => !keepSet.has(id));
  if (ids.length) await db.delete(bookChunk).where(and(eq(bookChunk.book, book), inArray(bookChunk.id, ids)));
  return ids.length;
}

// The query embedding comes from outside, so tests use a fake and the app uses Gemini.
export type QueryEmbedder = (query: string) => Promise<number[]>;

export function createRetriever(db: Db, embedQuery: QueryEmbedder): Retriever {
  return {
    async retrieve(query, opts) {
      const k = opts.k ?? DEFAULT_K;
      const mode = opts.mode ?? "hybrid";
      if (!query.trim() || k <= 0) return [];
      if (mode === "keyword") return ranked(await keyword(db, query, opts, k));
      if (mode === "vector") return ranked(await vector(db, await embedQuery(query), opts, k));
      const [kw, vec] = await Promise.all([keyword(db, query, opts, CANDIDATES), embedQuery(query).then((v) => vector(db, v, opts, CANDIDATES))]);
      return fuseRrf([kw, vec], k);
    },
  };
}

// Reciprocal rank fusion: each hit scores the sum over lists of 1 / (RRF_K + rank), rank from 1.
// Ties keep the order of first appearance (list order, then rank).
export function fuseRrf(lists: Omit<Hit, "rank">[][], k: number): Hit[] {
  const fused = new Map<string, { hit: Omit<Hit, "rank">; score: number; first: number }>();
  let seen = 0;
  for (const list of lists) {
    list.forEach((hit, i) => {
      const add = 1 / (RRF_K + i + 1);
      const prev = fused.get(hit.id);
      if (prev) prev.score += add;
      else fused.set(hit.id, { hit, score: add, first: seen++ });
    });
  }
  return [...fused.values()]
    .sort((a, b) => b.score - a.score || a.first - b.first)
    .slice(0, k)
    .map((f, i) => ({ ...f.hit, score: f.score, rank: i + 1 }));
}

const ranked = (hits: Omit<Hit, "rank">[]): Hit[] => hits.map((h, i) => ({ ...h, rank: i + 1 }));

const columns = {
  id: bookChunk.id,
  book: bookChunk.book,
  chapter: bookChunk.chapter,
  section: bookChunk.section,
  pageStart: bookChunk.pageStart,
  pageEnd: bookChunk.pageEnd,
  printedPage: bookChunk.printedPage,
  text: bookChunk.text,
};

type Row = { [K in keyof typeof columns]: (typeof columns)[K]["_"]["data"] | (K extends "printedPage" ? null : never) } & { score: number };

const toHit = ({ printedPage, score, ...r }: Row): Omit<Hit, "rank"> => ({ ...r, ...(printedPage ? { printedPage } : {}), score: Number(score) });

function scope(opts: RetrieveOpts): SQL | undefined {
  return and(eq(bookChunk.book, opts.book), opts.chapter === undefined ? undefined : eq(bookChunk.chapter, opts.chapter));
}

// websearch_to_tsquery accepts any user text without syntax errors. It ANDs the words, which is too
// strict for a question ("how did Twitter deliver home timelines" shares few words with the answer),
// so every AND in the generated query becomes OR and ts_rank puts chunks with more words first. The
// decision is made on the generated tsquery, not the raw text: a query with a negation (any "!",
// however "-word" was written) keeps its exact meaning, as does one with a quoted phrase. Hyphenated
// words stay phrases (<->), which the rewrite leaves alone. The text is always a bound parameter.
export const hasQuotedPhrase = (query: string) => query.includes('"');

async function keyword(db: Db, query: string, opts: RetrieveOpts, limit: number): Promise<Omit<Hit, "rank">[]> {
  const web = sql`websearch_to_tsquery('english', ${query})`;
  const q = hasQuotedPhrase(query) ? web : sql`(case when strpos(${web}::text, '!') > 0 then ${web} else replace(${web}::text, ' & ', ' | ')::tsquery end)`;
  const score = sql<number>`ts_rank(${bookChunk.tsv}, ${q})`;
  const rows = await db
    .select({ ...columns, score })
    .from(bookChunk)
    .where(and(scope(opts), sql`${bookChunk.tsv} @@ ${q}`))
    .orderBy(sql`${score} desc`, bookChunk.id)
    .limit(limit);
  return rows.map(toHit);
}

// Cosine similarity, 1 - cosine distance, so higher is better as with ts_rank. The HNSW index returns
// at most hnsw.ef_search candidates before the book and chapter filter, so a chapter-scoped search
// could come back short or empty. Iterative scan (pgvector 0.8+, Neon and PGlite have it) keeps
// scanning until the filter has enough rows; relaxed_order can return them slightly out of order, so
// they are sorted again here.
const EF_SEARCH = Math.max(CANDIDATES * 4, 200);

async function vector(db: Db, embedding: number[], opts: RetrieveOpts, limit: number): Promise<Omit<Hit, "rank">[]> {
  if (embedding.length !== EMBED_DIMS) throw new Error(`query embedding has ${embedding.length} dimensions, not ${EMBED_DIMS}`);
  const v = sql`${JSON.stringify(embedding)}::halfvec(${sql.raw(String(EMBED_DIMS))})`;
  const distance = sql`${bookChunk.embedding} <=> ${v}`;
  const rows = await db.transaction(async (tx) => {
    await tx.execute(sql.raw(`set local hnsw.ef_search = ${EF_SEARCH}`));
    await tx.execute(sql.raw("set local hnsw.iterative_scan = relaxed_order"));
    return tx
      .select({ ...columns, score: sql<number>`1 - (${distance})` })
      .from(bookChunk)
      .where(and(scope(opts), sql`${bookChunk.embedding} is not null`))
      .orderBy(distance, bookChunk.id)
      .limit(limit);
  });
  return rows
    .map(toHit)
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
