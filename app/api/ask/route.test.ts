// POST /api/ask: owner only, answers cite retrieved passages, weak retrieval says "not in the book",
// and passages never reach a non-owner or the logs.
import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";
import { createTestDb, insertUser, warmTestDb, WARM_MS } from "@/src/db/testing";
import { askRoute, type AskCtx } from "@/src/rag/ask";
import { fakeEmbed } from "@/src/rag/fixture";
import { replaceBook } from "@/src/rag/store";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const OWNER = { id: "owner", githubId: "9999" };
const STRANGER = { id: "someone", githubId: "1234" };
const PASSAGE = "Twitter delivers the home timeline by fan-out on write to a cache per user.";
const usage = { inputTokens: { total: 1_000, noCache: 1_000, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 100, text: 100, reasoning: undefined } };

let db: Db;
let modelCalls: number;
let reply: unknown;
let fail: Error | undefined;

beforeEach(async () => {
  db = (await createTestDb()).db;
  await insertUser(db, "owner", "9999");
  modelCalls = 0;
  fail = undefined;
  reply = { notInBook: false, sentences: [{ text: "Twitter fans out each tweet to followers' timeline caches.", cites: ["demo.ch1.001", "made-up"] }, { text: "Uncited claim.", cites: [] }] };
  const chunk = (id: string, text: string) => ({ id, book: "demo", chapter: 1, section: "Describing Load", pageStart: 29, pageEnd: 30, text, context: "", embedding: fakeEmbed(text) });
  await replaceBook(db, "demo", [chunk("demo.ch1.001", PASSAGE), chunk("demo.ch1.002", "Load parameters describe requests per second.")]);
});
afterEach(() => vi.restoreAllMocks());

const ctx = (user: typeof OWNER | null): AskCtx => ({
  getUser: async () => user,
  ownerGithubId: "9999",
  deps: async () => ({
    db,
    ragDb: db,
    mailer: { send: async () => {} },
    embedQuery: async (q) => ({ vector: fakeEmbed(q), tokens: 10 }),
    minCosine: 0.3, // the fixture's bag-of-words vectors score lower than real ones
    model: new MockLanguageModelV4({
      doGenerate: async () => {
        modelCalls++;
        if (fail) throw fail;
        return { content: [{ type: "text", text: JSON.stringify(reply) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    }),
  }),
});
const ask = (body: unknown, user: typeof OWNER | null = OWNER) => askRoute(new Request("http://test/api/ask", { method: "POST", body: JSON.stringify(body) }), ctx(user));

describe("POST /api/ask", () => {
  it("needs a sign-in, and refuses everyone but the owner without any passage", async () => {
    const out = await ask({ question: "twitter timeline", book: "demo" }, null);
    expect(out.status).toBe(401);
    const res = await ask({ question: "twitter timeline", book: "demo" }, STRANGER);
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(JSON.parse(text)).toMatchObject({ error: "owner_only" });
    expect(text).not.toContain("fan-out");
    expect(modelCalls).toBe(0);
  });

  it("answers the owner sentence by sentence, keeping only citations of retrieved passages", async () => {
    const res = await ask({ question: "how does twitter deliver the home timeline", book: "demo" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.notInBook).toBe(false);
    expect(body.sentences).toEqual([{ text: "Twitter fans out each tweet to followers' timeline caches.", cites: ["demo.ch1.001"] }]);
    expect(body.hits).toEqual([expect.objectContaining({ id: "demo.ch1.001", section: "Describing Load", pageStart: 29, pageEnd: 30, text: PASSAGE })]);
  });

  it("records the embedding and the answer in the ledger as ask", async () => {
    await ask({ question: "how does twitter deliver the home timeline", book: "demo" });
    const rows = await db.select({ purpose: ledger.purpose, model: ledger.model, status: ledger.status, cost: ledger.costMicros }).from(ledger);
    expect(rows).toEqual([
      { purpose: "ask", model: "gemini-embedding-2-online", status: "settled", cost: 2 }, // 10 tokens at $0.20/1M, rounded up
      { purpose: "ask", model: "claude-haiku-5-5", status: "settled", cost: 150 }, // 1,000 x 0.1 + 100 x 0.5
    ]);
  });

  it("says not in the book without calling the model when retrieval is weak", async () => {
    const body = await (await ask({ question: "zebra crossings in penguin colonies", book: "demo" })).json();
    expect(body).toEqual({ notInBook: true, sentences: [], hits: [] });
    expect(modelCalls).toBe(0);
  });

  it("says not in the book without calling the model when an off-topic question shares only a common word", async () => {
    // "second" matches the keyword index; the question is still nowhere near the book.
    const body = await (await ask({ question: "which football team won the cup in the second half", book: "demo" })).json();
    expect(body).toEqual({ notInBook: true, sentences: [], hits: [] });
    expect(modelCalls).toBe(0);
  });

  it("says not in the book when the model finds no answer or cites nothing it was given", async () => {
    reply = { notInBook: true, sentences: [] };
    expect(await (await ask({ question: "twitter timeline", book: "demo" })).json()).toEqual({ notInBook: true, sentences: [], hits: [] });
    reply = { notInBook: false, sentences: [{ text: "Invented.", cites: ["demo.ch9.001"] }] };
    expect(await (await ask({ question: "twitter timeline", book: "demo" })).json()).toEqual({ notInBook: true, sentences: [], hits: [] });
  });

  it("logs a model failure without the passages and answers 502", async () => {
    const logged: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void logged.push(a.map(String).join(" ")));
    fail = Object.assign(new Error(`bad request with ${PASSAGE}`), { name: "AI_APICallError", statusCode: 400 });
    const res = await ask({ question: "twitter timeline", book: "demo" });
    expect(res.status).toBe(502);
    expect(logged.join("\n")).not.toContain("fan-out");
    expect(logged.join("\n")).toContain("AI_APICallError");
  });

  it("rejects a bad body", async () => {
    expect((await ask({ question: "" })).status).toBe(400);
    expect((await ask({ question: "q", book: "../x" })).status).toBe(400);
  });
});
