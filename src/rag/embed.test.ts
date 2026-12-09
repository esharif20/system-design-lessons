import { describe, expect, it } from "vitest";
import { BatchRefused, geminiBatchEmbedder, normalise } from "./embed";

const vec = (first: number) => [first, ...new Array(1023).fill(0), 99]; // 1,025 dims; the tail is cut

describe("normalise", () => {
  it("cuts to 768 dimensions and scales to unit length", () => {
    const v = normalise([3, 4, ...new Array(800).fill(0)]);
    expect(v).toHaveLength(768);
    expect(v.slice(0, 2)).toEqual([0.6, 0.8]);
  });
  it("refuses a short or zero vector", () => {
    expect(() => normalise([1, 2])).toThrow(/fewer than 768/);
    expect(() => normalise(new Array(768).fill(0))).toThrow(/zeros/);
  });
});

describe("geminiBatchEmbedder", () => {
  it("enqueues one inline batch, polls until done, and returns vectors in input order", async () => {
    const calls: { url: string; body?: unknown }[] = [];
    let polls = 0;
    const fakeFetch = (async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.endsWith(":asyncBatchEmbedContent")) return Response.json({ name: "batches/b1" });
      polls++;
      if (polls === 1) return Response.json({ name: "batches/b1", metadata: { state: "BATCH_STATE_RUNNING" } });
      // The shape Gemini returned for the real ddia-1e batch on 9 December 2026 (values masked).
      const inlinedResponses = {
        inlinedResponses: [
          { metadata: { key: "1" }, response: { embedding: { values: vec(2) }, usageMetadata: { promptTokenCount: 7 } } },
          { metadata: { key: "0" }, response: { embedding: { values: vec(1) }, usageMetadata: { promptTokenCount: 5 } } },
        ],
      };
      return Response.json({
        name: "batches/b1",
        metadata: { "@type": "type.googleapis.com/google.ai.generativelanguage.v1main.EmbedContentBatch", state: "BATCH_STATE_SUCCEEDED", output: { inlinedResponses } },
        done: true,
        response: { "@type": "type.googleapis.com/google.ai.generativelanguage.v1main.EmbedContentBatchOutput", inlinedResponses },
      });
    }) as typeof fetch;
    const embedDocs = geminiBatchEmbedder({ apiKey: "k", fetch: fakeFetch, sleep: async () => {} });
    const r = await embedDocs(["first", "second"]);
    expect(r.tokens).toBe(12);
    expect(r.vectors.map((v) => [v.length, v[0]])).toEqual([[768, 1], [768, 1]]);
    expect(calls[0].url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:asyncBatchEmbedContent");
    expect(calls[0].body).toMatchObject({
      batch: { inputConfig: { requests: { requests: [{ request: { content: { parts: [{ text: "first" }] }, embedContentConfig: { outputDimensionality: 768 } }, metadata: { key: "0" } }, expect.anything()] } } },
    });
    expect(calls.slice(1).map((c) => c.url)).toEqual(["https://generativelanguage.googleapis.com/v1beta/batches/b1", "https://generativelanguage.googleapis.com/v1beta/batches/b1"]);
  });

  it("fails on a failed job or a missing embedding, without echoing request text", async () => {
    const failing = (job: object) =>
      geminiBatchEmbedder({
        apiKey: "k",
        sleep: async () => {},
        fetch: (async (url: string) => (url.includes(":async") ? Response.json({ name: "batches/b2" }) : Response.json({ done: true, metadata: job, response: (job as { output?: object }).output ?? {} }))) as typeof fetch,
      });
    await expect(failing({ state: "BATCH_STATE_FAILED" })(["secret passage"])).rejects.toThrow(/^embedding batch batches\/b2 ended BATCH_STATE_FAILED$/);
    await expect(failing({ state: "BATCH_STATE_SUCCEEDED", output: { inlinedResponses: { inlinedResponses: [{ error: { code: 400 } }] } } })(["secret passage"])).rejects.toThrow(/^embedding 0 failed: error 400$/);
  });
});

describe("geminiBatchEmbedder when the batch is refused", () => {
  it("retries a rate-limited enqueue, then gives up with an error that says nothing was billed", async () => {
    let tries = 0;
    const sleeps: number[] = [];
    const embedDocs = geminiBatchEmbedder({
      apiKey: "k",
      sleep: async (ms) => void sleeps.push(ms),
      fetch: (async () => (tries++, new Response("{}", { status: 429 }))) as typeof fetch,
    });
    const err = await embedDocs(["a"]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BatchRefused);
    expect((err as BatchRefused).message).toBe("embedding batch was refused: HTTP 429");
    expect(tries).toBe(4);
    expect(sleeps).toEqual([30_000, 60_000, 90_000]);
  });

  it("succeeds when a retry is accepted", async () => {
    let tries = 0;
    const embedDocs = geminiBatchEmbedder({
      apiKey: "k",
      sleep: async () => {},
      fetch: (async (url: string) => {
        if (url.endsWith(":asyncBatchEmbedContent")) return ++tries < 2 ? new Response("{}", { status: 429 }) : Response.json({ name: "batches/b3" });
        return Response.json({ done: true, metadata: { state: "BATCH_STATE_SUCCEEDED" }, response: { inlinedResponses: { inlinedResponses: [{ response: { embedding: { values: vec(1) } } }] } } });
      }) as typeof fetch,
    });
    expect((await embedDocs(["a"])).vectors).toHaveLength(1);
  });
});
