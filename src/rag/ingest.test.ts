import { execFileSync } from "node:child_process";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/src/db";
import { bookChunk, ledger } from "@/src/db/schema";
import { createTestDb } from "@/src/db/testing";
import { ASK_PREVIEW_CHARS, main, type CliEnv } from "./cli";
import { fakeEmbed, fixtureBook } from "./fixture";
import { runIngest, type IngestDeps } from "./ingest";
import { createRetriever } from "./store";

// Each context reply: 20,000 cached prompt tokens read, 300 fresh, 30 out = $0.000245 at Haiku rates (200 + 30 + 15 micros).
const usage = { inputTokens: { total: 20_300, noCache: 300, cacheRead: 20_000, cacheWrite: 0 }, outputTokens: { total: 30, text: 30, reasoning: undefined } };

let db: Db;
let printed: string[];
let calls: number;
let embedCalls: string[][];
const limits = { monthlyCapMicros: 50_000_000, dailyCapMicros: 1_000, alertThresholds: [] };

function deps(over: Partial<IngestDeps> = {}): IngestDeps {
  return {
    db,
    mailer: { send: async () => {} },
    limits,
    print: (l) => void printed.push(l),
    readBook: async () => fixtureBook(),
    contextModel: new MockLanguageModelV4({
      doGenerate: async () => {
        calls++;
        return { content: [{ type: "text", text: ` Sentence ${calls}.\n` }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    }),
    embedDocs: async (texts) => {
      embedCalls.push(texts);
      return { vectors: texts.map(fakeEmbed), tokens: 1_000 };
    },
    ...over,
  };
}

beforeEach(async () => {
  db = (await createTestDb()).db;
  printed = [];
  calls = 0;
  embedCalls = [];
});

describe("runIngest", () => {
  it("prints an estimate and spends nothing without --yes", async () => {
    const r = await runIngest(deps(), { book: "demo", yes: false, maxGbp: 3 });
    expect(r.status).toBe("estimated");
    expect(r.estimateMicros).toBeGreaterThan(0);
    expect(calls + embedCalls.length).toBe(0);
    expect(await db.select().from(ledger)).toEqual([]);
    expect(printed.join("\n")).toMatch(/6 chunks in 2 chapters[\s\S]*estimate \(upper\)[\s\S]*--yes/);
  });

  it("refuses before any call when the estimate is over --max-gbp", async () => {
    const r = await runIngest(deps(), { book: "demo", yes: true, maxGbp: 0.000001 });
    expect(r.status).toBe("refused");
    expect(calls).toBe(0);
    expect(await db.select().from(ledger)).toEqual([]);
  });

  it("indexes with context and embeddings and records the real spend as ingest, past the daily cap", async () => {
    const r = await runIngest(deps(), { book: "demo", yes: true, maxGbp: 3 });
    expect(r.status).toBe("indexed");
    expect(calls).toBe(6);
    const rows = await db.select().from(bookChunk);
    expect(rows).toHaveLength(6);
    expect(rows.every((c) => /^Sentence \d\.$/.test(c.context))).toBe(true);
    expect(embedCalls[0][0]).toMatch(/^title: Scaling Twitter and Other Stories \| text: Sentence \d\. The intro example/);
    const spend = await db.select({ purpose: ledger.purpose, model: ledger.model, status: ledger.status, cost: ledger.costMicros }).from(ledger);
    expect(spend).toEqual([
      { purpose: "ingest", model: "claude-haiku-5-5", status: "settled", cost: 6 * 245 },
      { purpose: "ingest", model: "gemini-embedding-2", status: "settled", cost: 100 }, // 1,000 tokens at $0.10/1M
    ]);
    expect(r.spentMicros).toBe(6 * 245 + 100);
  });

  it("stops at the cap mid-run, settles what was billed and leaves the index alone", async () => {
    const tiny = 0.0012; // £0.0012 = 1,566 micros: room for the first replies only, once embeddings are allowed for
    const before = await runIngest(deps(), { book: "demo", yes: false, maxGbp: tiny });
    expect(before.status).toBe("estimated"); // the upper estimate fits under this cap...
    const r = await runIngest(
      deps({ contextModel: new MockLanguageModelV4({ doGenerate: async () => (calls++, { content: [{ type: "text", text: "S." }], finishReason: { unified: "stop", raw: undefined }, usage: { ...usage, outputTokens: { total: 2_000, text: 2_000, reasoning: undefined } }, warnings: [] }) }) }),
      { book: "demo", yes: true, maxGbp: tiny },
    ); // ...but each reply costs $0.00123 (200 + 30 + 1,000 micros), far above it
    expect(r.status).toBe("stopped");
    expect(embedCalls).toEqual([]);
    expect(await db.select().from(bookChunk)).toEqual([]);
    const [row] = await db.select().from(ledger);
    expect(row).toMatchObject({ purpose: "ingest", status: "settled", costMicros: calls * 1_230 });
    expect(printed.at(-1)).toMatch(/stopped at the --max-gbp cap/);
  });
});

describe("rag CLI", () => {
  const env = (): CliEnv => ({
    db,
    print: (l) => void printed.push(l),
    ingestDeps: () => {
      const { db: _db, print: _print, ...rest } = deps();
      return rest;
    },
    retriever: () => createRetriever(db, async (q) => fakeEmbed(q)),
  });
  const tree = () => execFileSync("git", ["status", "--porcelain", "--ignored"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

  it("ingests and answers without writing any file", async () => {
    const before = tree();
    expect(await main(["ingest", "demo", "--yes"], env())).toBe(0);
    expect(await main(["ask", "fanout", "example", "--book", "demo", "--k", "2"], env())).toBe(0);
    expect(tree()).toBe(before);
  });

  it("prints section, pages, score and at most 300 characters of each hit", async () => {
    await main(["ingest", "demo", "--yes"], env());
    printed = [];
    await main(["ask", "hashing example", "--book", "demo", "--chapter", "2", "--mode", "keyword"], env());
    expect(printed[0]).toMatch(/^1\. demo\.ch2\.002 {2}ch\. 2, Hash Indexes, pp\. 6-7 \(PDF\) {2}score \d\.\d{4}\n {3}The hashing example/);
    for (const p of printed) expect(p.split("\n")[1].length).toBeLessThanOrEqual(3 + ASK_PREVIEW_CHARS);
  });

  it("needs --yes to spend and rejects bad arguments", async () => {
    expect(await main(["ingest", "demo"], env())).toBe(0);
    expect(calls).toBe(0);
    expect(await main(["ingest", "../etc"], env())).toBe(1);
    expect(await main(["ask", "q", "--mode", "fuzzy"], env())).toBe(1);
    expect(await main(["ingest", "demo", "--max-gbp"], env())).toBe(1);
  });
});
