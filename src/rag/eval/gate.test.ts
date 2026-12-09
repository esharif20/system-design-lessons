import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { gateLines, pickThreshold } from "./gate";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

describe("pickThreshold", () => {
  it("sits halfway between the weakest in-book score and the strongest off-topic one when they separate", () => {
    expect(pickThreshold([0.7, 0.8, 0.65], [0.4, 0.5])).toEqual({ threshold: 0.575, inBookBlocked: 0, offTopicPassed: 0 });
  });
  it("blocks no in-book question when they overlap, and says how many off-topic ones get through", () => {
    expect(pickThreshold([0.7, 0.5, 0.9], [0.4, 0.6, 0.55])).toEqual({ threshold: 0.5, inBookBlocked: 0, offTopicPassed: 2 });
  });
});

describe("gateLines", () => {
  it("prints ids and scores only", () => {
    expect(gateLines({ q01: 0.71234 }, { x01: 0.41 }, { threshold: 0.56, inBookBlocked: 0, offTopicPassed: 0 })).toEqual([
      "gate: in-book q01 0.712",
      "gate: off-topic x01 0.410",
      "gate: threshold 0.560 (in-book blocked 0, off-topic passed 0)",
    ]);
  });
});

describe("runGate", () => {
  it("scores both sets against the index and records the query embeddings as eval spend", async () => {
    const { createTestDb } = await import("@/src/db/testing");
    const { ledger } = await import("@/src/db/schema");
    const { replaceBook } = await import("../store");
    const { fakeEmbed } = await import("../fixture");
    const { runGate } = await import("./gate");
    const { db } = await createTestDb();
    const text = "Twitter fans out each tweet to follower timeline caches.";
    await replaceBook(db, "demo", [{ id: "demo.ch1.001", book: "demo", chapter: 1, section: "S", pageStart: 1, pageEnd: 1, text, context: "", embedding: fakeEmbed(text) }]);
    const printed: string[] = [];
    const r = await runGate(
      { db, mailer: { send: async () => {} }, print: (l) => void printed.push(l), embedQuery: async (q) => ({ vector: fakeEmbed(q), tokens: 10 }) },
      { book: "demo", inBook: [{ id: "q01", question: "twitter follower timeline caches" }], offTopic: [{ id: "x01", question: "boil an egg" }] },
    );
    expect(r.inBook.q01).toBeGreaterThan(r.offTopic.x01);
    expect(r.result.inBookBlocked + r.result.offTopicPassed).toBe(0);
    expect(printed.join("\n")).not.toMatch(/twitter|egg/i);
    expect((await db.select().from(ledger)).map((x) => [x.purpose, x.model])).toEqual([["eval", "gemini-embedding-2-online"]]);
  });
});
