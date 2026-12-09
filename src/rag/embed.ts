// Embeddings by gemini-embedding-2, truncated to 768 dimensions and normalised (a truncated vector
// is no longer unit length). Documents go through the Batch API at half price; a query is one
// embedContent call. gemini-embedding-2 takes the task as a text prefix, not a taskType option
// (https://ai.google.dev/gemini-api/docs/embeddings, "Task types with Embeddings 2").
import { embed, type EmbeddingModel } from "ai";
import type { Chunk } from "./types";
import { EMBED_DIMS } from "./store";

export const EMBED_MODEL = "gemini-embedding-2";

export const queryText = (q: string) => `task: question answering | query: ${q}`;
export const documentText = (c: Pick<Chunk, "section" | "context" | "text">) => `title: ${c.section} | text: ${c.context} ${c.text}`;

export function normalise(v: number[], dims = EMBED_DIMS): number[] {
  if (v.length < dims) throw new Error(`embedding has ${v.length} dimensions, fewer than ${dims}`);
  const cut = v.slice(0, dims);
  const n = Math.hypot(...cut);
  if (!n) throw new Error("embedding is all zeros");
  return cut.map((x) => x / n);
}

// For the retriever: one query, one call. Usage goes to the caller for the ledger.
export function queryEmbedder(model: EmbeddingModel, onTokens?: (tokens: number) => void) {
  return async (query: string): Promise<number[]> => {
    const r = await embed({
      model,
      value: queryText(query),
      providerOptions: { google: { outputDimensionality: EMBED_DIMS } },
      maxRetries: 1,
    });
    onTokens?.(Number.isFinite(r.usage?.tokens) ? r.usage!.tokens : 0);
    return normalise(r.embedding);
  };
}

// The batch was never accepted, so nothing was billed and nothing should be recorded.
export class BatchRefused extends Error {}

export type DocEmbedder = (texts: string[]) => Promise<{ vectors: number[][]; tokens: number | undefined }>;

type BatchDeps = { apiKey: string; fetch?: typeof fetch; pollMs?: number; timeoutMs?: number; sleep?: (ms: number) => Promise<void>; log?: (line: string) => void };

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const DONE = new Set(["JOB_STATE_SUCCEEDED", "JOB_STATE_FAILED", "JOB_STATE_CANCELLED", "JOB_STATE_EXPIRED", "BATCH_STATE_SUCCEEDED", "BATCH_STATE_FAILED", "BATCH_STATE_CANCELLED", "BATCH_STATE_EXPIRED"]);

type InlinedResponse = { response?: { embedding?: { values?: number[] }; usageMetadata?: { promptTokenCount?: number } }; error?: { code?: number }; metadata?: { key?: string } };
type Inlined = { inlinedResponses?: InlinedResponse[] };
// The batch is a long-running operation: `metadata` is the EmbedContentBatch (state, and output once
// done), and when done `response` is the EmbedContentBatchOutput itself.
type Operation = { done?: boolean; metadata?: { state?: string; output?: { inlinedResponses?: Inlined } }; response?: { inlinedResponses?: Inlined } };

// Enqueues one inline embeddings batch (asyncBatchEmbedContent), polls it, and returns the vectors in
// input order. Errors carry the job state and HTTP status only, never request text.
export function geminiBatchEmbedder(deps: BatchDeps): DocEmbedder {
  const f = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const headers = { "content-type": "application/json", "x-goog-api-key": deps.apiKey };

  return async (texts) => {
    if (texts.length === 0) return { vectors: [], tokens: 0 };
    const body = {
      batch: {
        displayName: `sdm-rag-${texts.length}`,
        inputConfig: {
          requests: {
            requests: texts.map((text, i) => ({
              request: { model: `models/${EMBED_MODEL}`, content: { parts: [{ text }] }, embedContentConfig: { outputDimensionality: EMBED_DIMS } },
              metadata: { key: String(i) },
            })),
          },
        },
      },
    };
    // A rate limit (429) or overload (503) on enqueue is retried with a growing wait.
    let created = await f(`${BASE}/models/${EMBED_MODEL}:asyncBatchEmbedContent`, { method: "POST", headers, body: JSON.stringify(body) });
    for (let attempt = 1; !created.ok && (created.status === 429 || created.status === 503) && attempt <= 3; attempt++) {
      deps.log?.(`embedding batch refused (HTTP ${created.status}); retrying in ${attempt * 30} s`);
      await sleep(attempt * 30_000);
      created = await f(`${BASE}/models/${EMBED_MODEL}:asyncBatchEmbedContent`, { method: "POST", headers, body: JSON.stringify(body) });
    }
    if (!created.ok) throw new BatchRefused(`embedding batch was refused: HTTP ${created.status}`);
    const name = ((await created.json()) as { name?: string }).name;
    if (!name) throw new Error("embedding batch returned no name");
    deps.log?.(`embedding batch ${name} enqueued (${texts.length} requests)`);

    const deadline = Date.now() + (deps.timeoutMs ?? 6 * 3_600_000);
    let op: Operation;
    for (;;) {
      const res = await f(`${BASE}/${name}`, { headers });
      if (!res.ok) throw new Error(`embedding batch ${name}: HTTP ${res.status}`);
      op = (await res.json()) as Operation;
      if (op.done || DONE.has(op.metadata?.state ?? "")) break;
      if (Date.now() > deadline) throw new Error(`embedding batch ${name} still ${op.metadata?.state} at the timeout`);
      deps.log?.(`embedding batch ${op.metadata?.state ?? "pending"}`);
      await sleep(deps.pollMs ?? 15_000);
    }
    const state = op.metadata?.state;
    if (state && !/SUCCEEDED$/.test(state)) throw new Error(`embedding batch ${name} ended ${state}`);

    const out = (op.response?.inlinedResponses ?? op.metadata?.output?.inlinedResponses)?.inlinedResponses ?? [];
    if (out.length !== texts.length) throw new Error(`embedding batch returned ${out.length} of ${texts.length} embeddings`);
    const vectors: number[][] = new Array(texts.length);
    let tokens: number | undefined = 0;
    out.forEach((r, i) => {
      const at = r.metadata?.key !== undefined ? Number(r.metadata.key) : i;
      if (r.error || !r.response?.embedding?.values) throw new Error(`embedding ${at} failed: ${r.error ? `error ${r.error.code ?? "?"}` : "no values"}`);
      vectors[at] = normalise(r.response.embedding.values);
      const t = r.response.usageMetadata?.promptTokenCount;
      tokens = tokens === undefined || t === undefined ? undefined : tokens + t;
    });
    return { vectors, tokens };
  };
}
