import { execFileSync } from "node:child_process";
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/src/db";
import { bookChunk, ledger } from "@/src/db/schema";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";
import { ASK_PREVIEW_CHARS, main, type CliEnv } from "./cli";
import { fakeEmbed, fixtureBook } from "./fixture";
import { runIngest, type IngestDeps } from "./ingest";
import { createRetriever } from "./store";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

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
  it("writes no context sentences by default (ADR 0006 amendment): no Haiku call, text-only embeddings", async () => {
    const r = await runIngest(deps(), { book: "demo", yes: true, maxGbp: 3 });
    expect(r.status).toBe("indexed");
    expect(calls).toBe(0);
    const rows = await db.select().from(bookChunk);
    expect(rows).toHaveLength(6);
    expect(rows.every((c) => c.context === "" && c.embedding !== null)).toBe(true);
    expect((await db.select().from(ledger)).map((x) => x.model)).toEqual(["gemini-embedding-2"]);
    expect(printed.join("\n")).toMatch(/context sentences £0\.00|context sentences 0(\.0)?p/);
  });

  it("keeps sentences an earlier --context run paid for, and re-embeds only changed chunks", async () => {
    await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
    const changed = deps({
      readBook: async () => {
        const src = fixtureBook();
        src.pages[6] = src.pages[6].replace("The hashing example number 6", "The hashing example number six");
        return src;
      },
    });
    await runIngest(changed, { book: "demo", yes: true, maxGbp: 3 });
    expect(calls).toBe(6); // none new
    expect(embedCalls.at(-1)).toHaveLength(1);
    const rows = await db.select().from(bookChunk);
    expect(rows.filter((c) => c.context === "").map((c) => c.text)).toEqual([expect.stringMatching(/number six/)]);
  });

  it("ends by printing the run's total spend, for the owner to log", async () => {
    await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
    expect(printed.at(-1)).toMatch(/^total spent this run: (£\d+\.\d{2}|\d+(\.\d)?p) \(ledger purpose "ingest"/);
  });

  it("keeps recording context spend after one failed ledger update", async () => {
    // The first ledger write fails once (a transient DB error); later cumulative updates must land.
    let failOnce = true;
    const flaky = new Proxy(db, {
      get(t, p) {
        if (p === "insert") {
          return (table: unknown) => {
            if (table === ledger && failOnce) {
              failOnce = false;
              throw new Error("transient");
            }
            return t.insert(table as typeof ledger);
          };
        }
        const v = Reflect.get(t, p);
        return typeof v === "function" ? v.bind(t) : v;
      },
    }) as Db;
    const r = await runIngest({ ...deps(), db: flaky, recordEvery: 2 }, { book: "demo", context: true, yes: true, maxGbp: 3 });
    expect(r.status).toBe("indexed");
    const ctx = (await db.select().from(ledger)).filter((x) => x.model === "claude-haiku-5-5");
    expect(ctx).toHaveLength(1);
    expect(ctx[0].usage).toEqual({ calls: 6 });
    expect(ctx[0].costMicros).toBe(6 * 245);
  });

  it("prints an estimate and spends nothing without --yes", async () => {
    const r = await runIngest(deps(), { book: "demo", context: true, yes: false, maxGbp: 3 });
    expect(r.status).toBe("estimated");
    expect(r.estimateMicros).toBeGreaterThan(0);
    expect(calls + embedCalls.length).toBe(0);
    expect(await db.select().from(ledger)).toEqual([]);
    expect(printed.join("\n")).toMatch(/6 chunks in 2 chapters[\s\S]*estimate \(upper\)[\s\S]*--yes/);
  });

  it("refuses before any call when the estimate is over --max-gbp", async () => {
    const r = await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 0.000001 });
    expect(r.status).toBe("refused");
    expect(calls).toBe(0);
    expect(await db.select().from(ledger)).toEqual([]);
  });

  it("indexes with context and embeddings and records the real spend as ingest, past the daily cap", async () => {
    const r = await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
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
    expect((await db.select().from(ledger)).some((r) => r.status === "reserved")).toBe(false);
    expect(r.spentMicros).toBe(6 * 245 + 100);
  });

  it("stops at the cap mid-run, settles what was billed and keeps the sentences it paid for", async () => {
    const tiny = 0.0012; // £0.0012 = 1,566 micros: room for the first replies only, once embeddings are allowed for
    const before = await runIngest(deps(), { book: "demo", context: true, yes: false, maxGbp: tiny });
    expect(before.status).toBe("estimated"); // the upper estimate fits under this cap...
    const r = await runIngest(
      deps({ contextModel: new MockLanguageModelV4({ doGenerate: async () => (calls++, { content: [{ type: "text", text: "S." }], finishReason: { unified: "stop", raw: undefined }, usage: { ...usage, outputTokens: { total: 2_000, text: 2_000, reasoning: undefined } }, warnings: [] }) }) }),
      { book: "demo", context: true, yes: true, maxGbp: tiny },
    ); // ...but each reply costs $0.00123 (200 + 30 + 1,000 micros), far above it
    expect(r.status).toBe("stopped");
    expect(embedCalls).toEqual([]);
    const kept = await db.select().from(bookChunk);
    expect(kept).toHaveLength(calls);
    expect(kept.every((c) => c.context === "S." && c.embedding === null)).toBe(true);
    const [row] = await db.select().from(ledger);
    expect(row).toMatchObject({ purpose: "ingest", status: "settled", costMicros: calls * 1_230 });
    expect(printed.at(-1)).toMatch(/stopped at the --max-gbp cap/);
  });
});

describe("runIngest resumes", () => {
  it("writes each sentence once paid for, so a failed embedding run never pays Haiku twice", async () => {
    await expect(runIngest(deps({ embedDocs: async () => Promise.reject(new Error("batch failed")) }), { book: "demo", context: true, yes: true, maxGbp: 3 })).rejects.toThrow("batch failed");
    expect(calls).toBe(6);
    expect((await db.select().from(bookChunk)).map((c) => [c.id, /^Sentence \d\.$/.test(c.context), c.embedding])).toEqual(
      ["demo.ch1.001", "demo.ch1.002", "demo.ch1.003", "demo.ch1.004", "demo.ch2.001", "demo.ch2.002"].map((id) => [id, true, null]),
    );
    printed = [];
    const r = await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
    expect(r.status).toBe("indexed");
    expect(calls).toBe(6); // no new Haiku calls
    expect(embedCalls.at(-1)).toHaveLength(6);
    expect((await db.select().from(bookChunk)).every((c) => c.embedding?.length === 768)).toBe(true);
    expect(printed.join("\n")).toMatch(/6 of 6 context sentences already paid for/);
    const haikuRows = (await db.select().from(ledger)).filter((x) => x.model === "claude-haiku-5-5");
    expect(haikuRows.map((x) => x.costMicros)).toEqual([6 * 245]);
  });

  it("does nothing and spends nothing when the index is complete", async () => {
    await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
    const before = await db.select().from(ledger);
    printed = [];
    const r = await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
    expect(r).toMatchObject({ status: "indexed", estimateMicros: 0, spentMicros: 0 });
    expect(calls).toBe(6);
    expect(embedCalls).toHaveLength(1);
    expect(await db.select().from(ledger)).toEqual(before);
  });

  it("pays again only for chunks whose text changed, and drops chunks that no longer exist", async () => {
    await runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 });
    await db.insert(bookChunk).values({ id: "demo.ch9.001", book: "demo", chapter: 9, section: "Gone", pageStart: 1, pageEnd: 1, text: "old", context: "old" });
    const changed = deps({
      readBook: async () => {
        const src = fixtureBook();
        src.pages[6] = src.pages[6].replace("The hashing example number 6", "The hashing example number six");
        return src;
      },
    });
    await runIngest(changed, { book: "demo", context: true, yes: true, maxGbp: 3 });
    expect(calls).toBe(7);
    expect(embedCalls.at(-1)).toHaveLength(1);
    expect(embedCalls.at(-1)![0]).toMatch(/number six/);
    const rows = await db.select().from(bookChunk);
    expect(rows.map((c) => c.id).sort()).toEqual(["demo.ch1.001", "demo.ch1.002", "demo.ch1.003", "demo.ch1.004", "demo.ch2.001", "demo.ch2.002"]);
  });
});

describe("runIngest spend", () => {
  it("is refused when the month has no room for the estimate, before any call", async () => {
    await db.insert(ledger).values({ id: "seed", userId: null, purpose: "review", model: "m", reservedMicros: 49_999_000, costMicros: 49_999_000, status: "settled", createdAt: new Date() });
    await expect(runIngest(deps(), { book: "demo", context: true, yes: true, maxGbp: 3 })).rejects.toMatchObject({ code: "budget_exhausted" });
    expect(calls).toBe(0);
  });

  it("leaves no reserved row when the run fails part way, and records what was spent", async () => {
    const failing = deps({ embedDocs: async () => Promise.reject(new Error("batch failed")) });
    await expect(runIngest(failing, { book: "demo", context: true, yes: true, maxGbp: 3 })).rejects.toThrow("batch failed");
    const rows = await db.select().from(ledger);
    expect(rows.map((r) => [r.model, r.status])).toEqual([
      ["claude-haiku-5-5", "settled"],
      ["gemini-embedding-2", "settled"],
    ]);
    expect(rows[0].costMicros).toBe(6 * 245);
    expect(rows[1].costMicros).toBeGreaterThan(0); // the batch's estimate: it may have run
  });

  it("raises the context row as replies arrive, so a killed run keeps its spend", async () => {
    let rowsSeenMidRun: { status: string; cost: number | null }[] = [];
    const big = deps({
      readBook: async () => {
        const src = fixtureBook();
        return { ...src, pages: src.pages.map((p) => p + "\n" + "Extra sentence here. ".repeat(400)) };
      },
      embedDocs: async (texts) => {
        rowsSeenMidRun = await db.select({ status: ledger.status, cost: ledger.costMicros }).from(ledger);
        return { vectors: texts.map(fakeEmbed), tokens: 1 };
      },
    });
    await runIngest(big, { book: "demo", context: true, yes: true, maxGbp: 3 });
    expect(calls).toBeGreaterThan(10);
    expect(rowsSeenMidRun).toEqual([{ status: "settled", cost: calls * 245 }]);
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
    expect(await main(["ingest", "demo", "--yes", "--context"], env())).toBe(0);
    expect(await main(["ask", "fanout", "example", "--book", "demo", "--k", "2"], env())).toBe(0);
    expect(tree()).toBe(before);
  });

  it("prints section, pages, score and at most 300 characters of each hit", async () => {
    await main(["ingest", "demo", "--yes", "--context"], env());
    printed = [];
    await main(["ask", "hashing example", "--book", "demo", "--chapter", "2", "--mode", "keyword"], env());
    expect(printed[0]).toMatch(/^1\. demo\.ch2\.002 {2}ch\. 2, Hash Indexes, pp\. 6-7 \(PDF\) {2}score \d\.\d{4}\n {3}The hashing example/);
    for (const p of printed) expect(p.split("\n")[1].length).toBeLessThanOrEqual(3 + ASK_PREVIEW_CHARS);
  });

  it("needs --yes to spend and rejects bad arguments", async () => {
    expect(await main(["ingest", "demo"], env())).toBe(0);
    expect(calls).toBe(0);
    expect(await main(["ingest", "../etc"], env())).toBe(1);
  });

  it("writes context sentences only with --context", async () => {
    expect(await main(["ingest", "demo", "--yes"], env())).toBe(0);
    expect(calls).toBe(0);
    expect(await main(["ask", "q", "--mode", "fuzzy"], env())).toBe(1);
    expect(await main(["ingest", "demo", "--max-gbp"], env())).toBe(1);
  });
});
