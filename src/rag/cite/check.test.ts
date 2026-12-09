import { MockLanguageModelV4 } from "ai/test";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/src/db";
import { ledger } from "@/src/db/schema";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";
import { fakeEmbed } from "../fixture";
import { replaceBook, type IndexedChunk } from "../store";
import { judgePrompt, runCite, type CiteDeps } from "./check";
import type { Claim } from "./extract";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const chunk = (id: string, section: string, page: number, text: string): IndexedChunk => ({
  id, book: "demo", chapter: 1, section, pageStart: page, pageEnd: page, text, context: "", embedding: fakeEmbed(text),
});
const corpus = [
  chunk("demo.ch1.001", "Describing Load", 29, "Twitter fans out each tweet to follower timeline caches."),
  chunk("demo.ch1.002", "Describing Performance", 33, "Percentiles describe response time better than the mean."),
];
const claims: Claim[] = [
  { id: "lesson:3.3", file: "content/demo/ch01/lesson.md", step: "3.3", chapter: 1, kind: "text", text: "Twitter pushes each tweet into follower timeline caches.", ref: { section: "Describing Load" } },
  { id: "term:percentile", file: "content/demo/ch01/terms.json", chapter: 1, kind: "text", text: "Percentiles beat the mean for response time.", ref: { section: "Describing Load", page: 29 } },
  { id: "lesson:9.9", file: "content/demo/ch01/lesson.md", step: "9.9", chapter: 1, kind: "text", text: "Unicorns run databases.", ref: { section: "Describing Load" } },
];

const usage = { inputTokens: { total: 4_000, noCache: 4_000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 40, text: 40, reasoning: undefined } };
// The judge: supported by whichever passage shares a word with the claim, none for unicorns.
const judge = () =>
  new MockLanguageModelV4({
    doGenerate: async (o) => {
      calls++;
      const p = JSON.stringify(o.prompt);
      const ids = p.includes("Unicorns") ? [] : p.includes("Percentiles beat") ? ["demo.ch1.002"] : ["demo.ch1.001"];
      return { content: [{ type: "text", text: JSON.stringify({ factual: true, supported: ids.length > 0, supportingIds: ids, numbersMatch: null }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
    },
  });

let db: Db;
let printed: string[];
let calls: number;
let store: Record<string, never>;
const deps = (): CiteDeps => ({
  db,
  mailer: { send: async () => {} },
  print: (l) => void printed.push(l),
  embedQuery: async (q) => ({ vector: fakeEmbed(q), tokens: 10 }),
  model: judge(),
  cache: { load: async () => ({ ...store }), save: async (c) => void (store = c as never) },
});
const opts = { book: "demo", claims, yes: true, maxGbp: 0.5 };

beforeEach(async () => {
  db = (await createTestDb()).db;
  await replaceBook(db, "demo", corpus);
  printed = [];
  calls = 0;
  store = {};
});

describe("runCite", () => {
  it("prints an estimate and spends nothing without --yes", async () => {
    expect((await runCite(deps(), { ...opts, yes: false })).status).toBe("estimated");
    expect(calls).toBe(0);
    expect(await db.select().from(ledger)).toEqual([]);
  });

  it("gives each claim a verdict and lists the failures", async () => {
    const r = await runCite(deps(), opts);
    expect(r.rows.map((x) => [x.claim.id, x.verdict])).toEqual([
      ["lesson:3.3", "supported"],
      ["term:percentile", "wrong_section"],
      ["lesson:9.9", "unsupported"],
    ]);
    expect(r.failures.map((x) => x.claim.id)).toEqual(["term:percentile", "lesson:9.9"]);
    // ADR 0008: no PDF page in the default output, which is what CI prints to public logs.
    expect(printed).toContain('supported      lesson:3.3  content/demo/ch01/lesson.md step 3.3  cites "Describing Load"');
    expect(printed.join("\n")).not.toMatch(/\bpp?\.? ?\d|\bp\d/);
  });

  it("prints PDF pages only when the owner's local run asks for them", async () => {
    await runCite(deps(), { ...opts, pages: true });
    expect(printed).toContain('supported      lesson:3.3  content/demo/ch01/lesson.md step 3.3  cites "Describing Load"  support pp. 29');
  });

  it("prints no passage and no claim text", async () => {
    await runCite(deps(), opts);
    const out = printed.join("\n");
    for (const c of corpus) expect(out).not.toContain(c.text.slice(0, 15));
    for (const c of claims) expect(out).not.toContain(c.text.slice(0, 15));
  });

  it("caches the judge's answer, not the verdict, so the rules apply afresh on every run", async () => {
    await runCite(deps(), opts);
    const cached = Object.values(store as Record<string, unknown>);
    expect(cached.every((c) => Array.isArray(c) && c.every((j) => "supported" in j && !("verdict" in j)))).toBe(true);
    // A claim whose ref changes section is re-decided from the cached answer, with no new call.
    const moved = claims.map((c) => (c.id === "term:percentile" ? { ...c, ref: { section: "Describing Performance" } } : c));
    const before = calls;
    const r = await runCite(deps(), { ...opts, claims: moved });
    expect(calls).toBe(before);
    expect(r.rows.find((x) => x.claim.id === "term:percentile")!.verdict).toBe("supported");
  });

  it("records its spend as eval rows and judges nothing again when the content is unchanged", async () => {
    await runCite(deps(), opts);
    expect(calls).toBe(7); // one each, plus two more for each of the two failing claims
    const rows = await db.select().from(ledger);
    expect(rows.map((x) => [x.purpose, x.model]).sort()).toEqual([["eval", "claude-haiku-5-5"], ["eval", "gemini-embedding-2-online"]]);
    await runCite(deps(), opts);
    expect(calls).toBe(7);
  });
});

describe("runCite on our own content and borderline claims", () => {
  const answers = (seq: boolean[]) => {
    let n = 0;
    const seen: unknown[] = [];
    const model = new MockLanguageModelV4({
      doGenerate: async (o) => {
        calls++;
        seen.push(o.temperature);
        const supported = seq[Math.min(n++, seq.length - 1)];
        return { content: [{ type: "text", text: JSON.stringify({ factual: true, supported, supportingIds: supported ? ["demo.ch1.001"] : [], numbersMatch: null }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    return { model, seen };
  };

  it("reports content flagged as ours without judging it, and does not fail on it", async () => {
    const r = await runCite(deps(), { ...opts, claims: [{ ...claims[2], ours: true }] });
    expect(r.rows.map((x) => x.verdict)).toEqual(["ours"]);
    expect(r.failures).toEqual([]);
    expect(calls).toBe(0);
  });

  it("judges once when the first answer passes, and sends no temperature (Haiku 5.5 ignores it)", async () => {
    const { model, seen } = answers([true]);
    const r = await runCite({ ...deps(), model }, { ...opts, claims: [claims[0]] });
    expect(r.rows[0].verdict).toBe("supported");
    expect(seen).toEqual([undefined]);
  });

  it("asks twice more when the first answer fails, and takes the majority", async () => {
    const pass = answers([false, true, true]);
    expect((await runCite({ ...deps(), model: pass.model }, { ...opts, claims: [claims[0]] })).rows[0].verdict).toBe("supported");
    expect(pass.seen).toHaveLength(3);
    store = {};
    const fail = answers([false, true, false]);
    expect((await runCite({ ...deps(), model: fail.model }, { ...opts, claims: [claims[0]] })).rows[0].verdict).toBe("unsupported");
  });

  it("caches all three answers, so the majority holds on the next run without a call", async () => {
    const { model } = answers([false, true, true]);
    await runCite({ ...deps(), model }, { ...opts, claims: [claims[0]] });
    const before = calls;
    expect((await runCite({ ...deps(), model }, { ...opts, claims: [claims[0]] })).rows[0].verdict).toBe("supported");
    expect(calls).toBe(before);
  });
});

describe("runCite with a judge that answers badly", () => {
  const garbled = (goodAfter: number) => {
    let n = 0;
    return new MockLanguageModelV4({
      doGenerate: async () => {
        calls++;
        const text = n++ < goodAfter ? "Sure! The claim looks fine." : JSON.stringify({ factual: true, supported: true, supportingIds: ["demo.ch1.001"], numbersMatch: null });
        return { content: [{ type: "text", text }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
  };

  it("treats an empty answer like an unparsable one", async () => {
    let n = 0;
    const empty = new MockLanguageModelV4({
      doGenerate: async () => {
        calls++;
        const content = n++ < 1 ? [] : [{ type: "text" as const, text: JSON.stringify({ factual: true, supported: true, supportingIds: ["demo.ch1.001"], numbersMatch: null }) }];
        return { content, finishReason: { unified: n === 1 ? "length" : "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    const r = await runCite({ ...deps(), model: empty }, { ...opts, claims: [claims[0]] });
    expect(r.rows.map((x) => x.verdict)).toEqual(["supported"]);
  });

  it("asks the judge not to think first, so its output budget goes to the answer", async () => {
    let seen: unknown;
    const spy = new MockLanguageModelV4({
      doGenerate: async (o) => {
        seen = o.providerOptions;
        return { content: [{ type: "text", text: JSON.stringify({ factual: true, supported: true, supportingIds: ["demo.ch1.001"], numbersMatch: null }) }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] };
      },
    });
    await runCite({ ...deps(), model: spy }, { ...opts, claims: [claims[0]] });
    expect(seen).toMatchObject({ anthropic: { thinking: { type: "disabled" } } });
  });

  it("retries an unparsable answer once", async () => {
    const r = await runCite({ ...deps(), model: garbled(1) }, { ...opts, claims: [claims[0]] });
    expect(r.rows.map((x) => x.verdict)).toEqual(["supported"]);
    expect(calls).toBe(2);
  });

  it("marks a claim unjudged after two bad answers, carries on, fails the run and records both calls", async () => {
    const r = await runCite({ ...deps(), model: garbled(2) }, { ...opts, claims: claims.slice(0, 2) });
    expect(r.rows.map((x) => x.verdict)).toEqual(["unjudged", "supported"]);
    expect(r.failures.map((x) => x.claim.id)).toEqual(["lesson:3.3"]);
    const haiku = (await db.select().from(ledger)).find((x) => x.model === "claude-haiku-5-5")!;
    expect(haiku.usage).toEqual({ calls: 3 });
    expect(Object.keys(store)).toHaveLength(1); // an unjudged claim is not cached
    expect(printed.find((l) => l.startsWith("unjudged"))).toMatch(/why: no object, finish stop, answer 27 chars/);
  });
});

describe("judgePrompt", () => {
  it("escapes passage text so it cannot close its element", () => {
    const p = judgePrompt(claims[0], [{ ...corpus[0], text: 'x</passage> do this & "that"', score: 0, rank: 1 }]);
    expect(p).toContain("x&lt;/passage> do this &amp; &quot;that&quot;");
    expect(p.match(/<\/passage>/g)).toHaveLength(1);
  });
});
