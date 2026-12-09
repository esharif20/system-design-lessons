import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/src/db";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";
import { fakeEmbed } from "./fixture";
import { createRetriever, fuseRrf, replaceBook, type IndexedChunk } from "./store";
import type { Hit, Retriever } from "./types";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const chunk = (id: string, chapter: number, text: string, context = ""): IndexedChunk => ({
  id,
  book: "demo",
  chapter,
  section: `Section ${id}`,
  pageStart: chapter * 10,
  pageEnd: chapter * 10 + 1,
  text,
  context,
  embedding: fakeEmbed(`${context} ${text}`),
});

const corpus = [
  chunk("a", 1, "Twitter delivers the home timeline by fan-out on write to a cache per user."),
  chunk("b", 1, "Load parameters describe requests per second and the ratio of reads to writes."),
  chunk("c", 2, "A hash index keeps an in-memory map from key to byte offset in the log."),
  chunk("d", 2, "Compaction merges log segments and throws away duplicate keys.", "Part of a chapter on storage engines."),
];

let db: Db;
let retriever: Retriever;
const ids = (hits: Hit[]) => hits.map((h) => h.id);

beforeEach(async () => {
  db = (await createTestDb()).db;
  await replaceBook(db, "demo", corpus);
  retriever = createRetriever(db, async (q) => fakeEmbed(q));
});

describe("fuseRrf", () => {
  it("adds 1 / (60 + rank) across lists and ranks by the sum", () => {
    const h = (id: string) => ({ id, book: "demo", chapter: 1, section: "", pageStart: 1, pageEnd: 1, text: "", score: 0 });
    const fused = fuseRrf([[h("x"), h("y"), h("z")], [h("z"), h("x")]], 10);
    expect(fused.map((f) => [f.id, f.rank])).toEqual([["x", 1], ["z", 2], ["y", 3]]);
    expect(fused[0].score).toBeCloseTo(0.0325224, 6); // 1/61 + 1/62
    expect(fused[1].score).toBeCloseTo(0.0322664, 6); // 1/63 + 1/61
    expect(fused[2].score).toBeCloseTo(0.0161290, 6); // 1/62
  });

  it("keeps the first list's order on a tie and cuts at k", () => {
    const h = (id: string) => ({ id, book: "demo", chapter: 1, section: "", pageStart: 1, pageEnd: 1, text: "", score: 0 });
    expect(ids(fuseRrf([[h("p")], [h("q")]], 1))).toEqual(["p"]);
  });
});

describe("retrieve", () => {
  it("keyword: ranks full-text matches, stems words and searches the context sentence too", async () => {
    expect(ids(await retriever.retrieve("timelines", { book: "demo", mode: "keyword" }))).toEqual(["a"]);
    expect(ids(await retriever.retrieve("storage engines", { book: "demo", mode: "keyword" }))).toEqual(["d"]);
    expect(ids(await retriever.retrieve('"zebra crossing" -twitter (', { book: "demo", mode: "keyword" }))).toEqual([]);
  });

  it("keyword: matches any word of a plain question, chunks with more of them first", async () => {
    const hits = await retriever.retrieve("how did twitter deliver home timelines and writes", { book: "demo", mode: "keyword" });
    expect(ids(hits)).toEqual(["a", "b"]);
    expect(ids(await retriever.retrieve('"home timeline" -cache', { book: "demo", mode: "keyword" }))).toEqual([]);
  });

  it("keyword: a plain question containing 'or' still matches any of its words", async () => {
    expect(ids(await retriever.retrieve("is the timeline pushed or pulled to followers", { book: "demo", mode: "keyword" }))).toEqual(["a"]);
  });

  it("keyword: a negation keeps its meaning however it is written", async () => {
    // Without the rule, "twitter (-cache)" would become twitter OR NOT cache and match b, c and d.
    expect(ids(await retriever.retrieve("twitter (-cache)", { book: "demo", mode: "keyword" }))).toEqual([]);
    expect(ids(await retriever.retrieve("log -compaction", { book: "demo", mode: "keyword" }))).toEqual(["c"]);
  });

  it("vector: ranks by cosine similarity to the query embedding", async () => {
    const hits = await retriever.retrieve("an in-memory hash map from key to offset", { book: "demo", mode: "vector", k: 2 });
    expect(ids(hits)[0]).toBe("c");
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
    expect(hits.map((h) => h.rank)).toEqual([1, 2]);
  });

  it("vector: keeps k results under a chapter filter when the HNSW index serves the query", async () => {
    // 300 chunks in chapter 1 sit nearer the query than any of the 10 in chapter 2. HNSW returns
    // ef_search candidates (default 40) before the filter, so without iterative scan the chapter-2
    // search comes back empty. Force the index: no sequential scan, no btree to filter by.
    const letters = (n: number) => n.toString(26).replace(/\d/g, (d) => "qrstuvwxyz"[Number(d)]);
    const many = [
      ...Array.from({ length: 300 }, (_, i) => chunk(`n${i}`, 1, `alpha beta gamma ${letters(i)}`)),
      ...Array.from({ length: 10 }, (_, i) => chunk(`f${i}`, 2, `alpha zeta eta theta iota ${letters(i)}`)),
    ];
    const { db: big, client } = await createTestDb();
    await replaceBook(big, "demo", many);
    await client.exec("drop index book_chunk_book_chapter_idx; set enable_seqscan = off;");
    const plan = await client.query<{ "QUERY PLAN": string }>(
      `explain select id from book_chunk where book = 'demo' and chapter = 2 order by embedding <=> '${JSON.stringify(fakeEmbed("alpha beta"))}'::halfvec(768) limit 5`,
    );
    expect(plan.rows.map((r) => r["QUERY PLAN"]).join("\n")).toContain("book_chunk_embedding_idx");
    const hits = await createRetriever(big, async (q) => fakeEmbed(q)).retrieve("alpha beta", { book: "demo", chapter: 2, mode: "vector", k: 5 });
    expect(hits).toHaveLength(5);
    expect(hits.every((h) => h.chapter === 2)).toBe(true);
    expect(hits.map((h) => h.score)).toEqual([...hits.map((h) => h.score)].sort((a, b) => b - a));
    // Its own database and an HNSW build over 310 rows: real work, 40-50 s with three suites running.
  }, 120_000);

  it("hybrid: fuses both lists, so a chunk either one finds can come back", async () => {
    // Both lists put a first (most query words); c and d come in on "log".
    const hits = await retriever.retrieve("twitter home timeline log", { book: "demo", k: 4 });
    expect(ids(hits)[0]).toBe("a");
    expect(ids(hits)).toEqual(expect.arrayContaining(["a", "c", "d"]));
    expect(hits[0].score).toBeCloseTo(1 / 61 + 1 / 61, 6); // first in both lists
  });

  it("filters by book and chapter and returns no context sentence", async () => {
    const hits = await retriever.retrieve("log keys", { book: "demo", chapter: 1, mode: "keyword" });
    expect(hits).toEqual([]);
    const [c] = await retriever.retrieve("hash index", { book: "demo", chapter: 2, mode: "keyword" });
    expect(c).toEqual({ id: "c", book: "demo", chapter: 2, section: "Section c", pageStart: 20, pageEnd: 21, text: corpus[2].text, score: expect.any(Number), rank: 1 });
    expect(await retriever.retrieve("hash index", { book: "other", mode: "hybrid" })).toEqual([]);
  });

  it("replaces a book's chunks on re-ingest", async () => {
    await replaceBook(db, "demo", [chunk("e", 3, "Only this chunk remains after the second ingest.")]);
    expect(ids(await retriever.retrieve("chunk remains", { book: "demo", mode: "keyword" }))).toEqual(["e"]);
    expect(await retriever.retrieve("hash index", { book: "demo", mode: "keyword" })).toEqual([]);
  });

  it("refuses an embedding of the wrong size", async () => {
    await expect(replaceBook(db, "demo", [{ ...chunk("f", 1, "x"), embedding: [1, 0] }])).rejects.toThrow(/2 dimensions/);
  });
});
