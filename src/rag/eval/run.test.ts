import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";
import { BatchRefused } from "../embed";
import { fakeEmbed } from "../fixture";
import { replaceBook, type IndexedChunk } from "../store";
import { renderReport } from "./report";
import { runEval, type EvalDeps, type Question } from "./run";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const chunk = (id: string, page: number, text: string, context: string): IndexedChunk => ({
  id, book: "demo", chapter: 1, section: `S ${id}`, pageStart: page, pageEnd: page, text, context, embedding: fakeEmbed(`${context} ${text}`),
});
const corpus = [
  chunk("demo.ch1.001", 10, "Twitter fans out each tweet to follower timeline caches.", "Describes the home timeline design."),
  chunk("demo.ch1.002", 20, "Percentiles describe response time better than the mean.", "On measuring latency."),
  chunk("demo.ch1.003", 30, "Partitions spread hot keys across nodes.", "Covers skewed workloads and hot spots."),
];
const questions: Question[] = [
  { id: "q01", chapter: 1, question: "how does twitter build home timelines", pages: [10] },
  { id: "q02", chapter: 1, question: "why use percentiles for latency", pages: [20] },
  { id: "q03", chapter: 1, question: "what relieves hot spots", pages: [30] },
];

let db: Db;
let printed: string[];
let embedDocCalls: number;
let fsCalls: string[];
let saved: Map<string, { key: string; vector: number[] }>;

function deps(over: Partial<EvalDeps> = {}, fsFail = false): EvalDeps {
  return {
    db,
    mailer: { send: async () => {} },
    print: (l) => void printed.push(l),
    embedQuery: async (q) => ({ vector: fakeEmbed(q), tokens: 10 }),
    embedDocs: async (texts) => (embedDocCalls++, { vectors: texts.map(fakeEmbed), tokens: 100 }),
    vectorCache: { load: async () => new Map(saved), save: async (m) => void (saved = new Map(m)) },
    fileSearch: {
      pdf: async () => new Uint8Array([1]),
      client: {
        createStore: async () => (fsCalls.push("create"), "fileSearchStores/s"),
        uploadPdf: async () => (fsCalls.push("upload"), "files/f"),
        importFile: async () => void fsCalls.push("import"),
        ask: async (_s, q) => {
          fsCalls.push("ask");
          if (fsFail) throw new Error("File Search interaction: HTTP 500");
          return { pages: q.includes("twitter") ? [10] : [99, 20], inputTokens: 1000, outputTokens: 100 };
        },
        deleteFile: async () => void fsCalls.push("delete file"),
        deleteStore: async () => void fsCalls.push("delete store"),
      },
    },
    ...over,
  };
}

beforeEach(async () => {
  db = (await createTestDb()).db;
  await replaceBook(db, "demo", corpus);
  printed = [];
  embedDocCalls = 0;
  fsCalls = [];
  saved = new Map();
});

const opts = { book: "demo", questions, yes: true, maxGbp: 0.5, fileSearch: true };

describe("runEval", () => {
  it("prints an estimate and spends nothing without --yes", async () => {
    const r = await runEval(deps(), { ...opts, yes: false });
    expect(r.status).toBe("estimated");
    expect(fsCalls).toEqual([]);
    expect(await db.select().from(ledger)).toEqual([]);
  });

  it("scores every arm, records spend as eval, and deletes the File Search file and store", async () => {
    const r = await runEval(deps(), opts);
    expect(r.status).toBe("done");
    expect(r.scores.keyword!.ranks).toEqual({ q01: 1, q02: 1, q03: 1 });
    expect(r.scores.hybrid!.recall1).toBe(1);
    expect(r.scores["hybrid-no-context"]!.recall10).toBe(1);
    expect(r.scores["file-search"]!.ranks).toEqual({ q01: 1, q02: 2, q03: null }); // q03 cites 99 and 20, not 30
    expect(fsCalls).toEqual(["create", "upload", "import", "ask", "ask", "ask", "delete file", "delete store"]);
    expect(printed).toEqual(expect.arrayContaining(["deleted the uploaded file files/f", "deleted the File Search store fileSearchStores/s"]));
    const rows = await db.select().from(ledger);
    expect(new Set(rows.map((x) => x.purpose))).toEqual(new Set(["eval"]));
    expect(rows.map((x) => x.model).sort()).toEqual(["gemini-3.1-flash-lite", "gemini-embedding-001", "gemini-embedding-2", "gemini-embedding-2-online"]);
    expect(rows.every((x) => x.status === "settled")).toBe(true);
  });

  it("prints ids, ranks and scores only, never chunk or question text", async () => {
    await runEval(deps(), opts);
    const out = printed.join("\n");
    for (const c of corpus) expect(out).not.toContain(c.text.slice(0, 20));
    for (const q of questions) expect(out).not.toContain(q.question);
  });

  it("deletes the file and store even when File Search fails part way", async () => {
    await expect(runEval(deps({}, true), opts)).rejects.toThrow(/HTTP 500/);
    expect(fsCalls.slice(-2)).toEqual(["delete file", "delete store"]);
  });

  it("falls back to its token estimate when the provider's count is not a number", async () => {
    const r = await runEval(deps({ embedQuery: async (q) => ({ vector: fakeEmbed(q), tokens: Number.NaN }) }), { ...opts, fileSearch: false });
    expect(r.status).toBe("done");
    expect((await db.select().from(ledger)).every((x) => Number.isFinite(x.costMicros))).toBe(true);
  });

  it("records nothing for a batch that was refused, since it never ran", async () => {
    const refused = deps({ embedDocs: async () => Promise.reject(new BatchRefused("embedding batch was refused: HTTP 429")) });
    await expect(runEval(refused, { ...opts, fileSearch: false })).rejects.toThrow(/refused/);
    expect((await db.select().from(ledger)).map((x) => x.model)).toEqual(["gemini-embedding-2-online"]);
  });

  it("embeds online when the batch is refused and an online embedder is given, recording it at the online rate", async () => {
    let online = 0;
    const refused = deps({
      embedDocs: async () => Promise.reject(new BatchRefused("embedding batch was refused: HTTP 429")),
      embedDocsOnline: async (texts) => (online++, { vectors: texts.map(fakeEmbed), tokens: 100 }),
    });
    const r = await runEval(refused, { ...opts, fileSearch: false });
    expect(r.status).toBe("done");
    expect(online).toBe(1);
    const rows = await db.select({ model: ledger.model, cost: ledger.costMicros }).from(ledger);
    expect(rows.map((x) => x.model)).toEqual(["gemini-embedding-2-online", "gemini-embedding-2-online"]); // queries, then documents
    expect(rows[1].cost).toBe(20); // 100 document tokens at $0.20/1M
    expect(printed.join("\n")).toMatch(/batch was refused; embedding online/);
  });

  it("reuses cached text-only embeddings on the next run", async () => {
    await runEval(deps(), { ...opts, fileSearch: false });
    await runEval(deps(), { ...opts, fileSearch: false });
    expect(embedDocCalls).toBe(1);
  });
});

describe("renderReport", () => {
  it("writes the table, a decision per step and ranks by id, without question text", async () => {
    const r = await runEval(deps(), opts);
    const md = renderReport(r.scores, { book: "demo", date: "2026-12-09", questions });
    expect(md).toContain("| hybrid | 100% | 100% | 100% | 1.000 |");
    expect(md).toMatch(/Context sentences: (keep|drop|no measurable gain)/);
    expect(md).toMatch(/Hybrid fusion \(RRF\): (keep|review)/);
    expect(md).toMatch(/Managed baseline:/);
    expect(md).toContain("| q03 | 1 | 1 | 1 | 1 | 1 | - |");
    for (const q of questions) expect(md).not.toContain(q.question);
  });
});

describe("decisions", () => {
  it("calls a gap within noise no measurable gain, not a loss", async () => {
    const { decisions } = await import("./report");
    const s = (recall5: number, mrr: number) => ({ recall1: 0, recall5, recall10: 1, mrr, ranks: {} });
    const out = decisions({ hybrid: s(1, 0.92), "hybrid-no-context": s(1, 0.925) });
    expect(out[0]).toBe("Context sentences: no measurable gain on this set (recall@5 100% vs 100%, MRR 0.920 vs 0.925). ADR 0006 keeps a step only if it improves recall@k, so they go; the ones for this book are already paid for. Decided 9 December 2026: `rag:ingest` writes them only with `--context` (ADR 0006 amendment).");
    expect(decisions({ hybrid: s(0.9, 0.8), "hybrid-no-context": s(1, 0.9) })[0]).toMatch(/^Context sentences: drop or rework/);
  });
});
