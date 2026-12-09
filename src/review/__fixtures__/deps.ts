// Test dependencies: PGlite, a mailer that records, mock models and the real simulator.
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { Mailer } from "@/src/budget/alerts";
import { createTestDb, insertUser } from "@/src/db/testing";
import type { ReviewDeps } from "../deps";
import { engine as simEngine } from "@/src/sim";
import { content } from "./scenario";

export const usage = (input = 100, output = 20) => ({
  inputTokens: { total: input, noCache: input, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: output, text: output, reasoning: undefined },
});

// A model that returns these texts in turn (the last one repeats).
export function textModel(...texts: string[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: texts[Math.min(i++, texts.length - 1)] }],
      finishReason: { unified: "stop", raw: undefined },
      usage: usage(),
      warnings: [],
    }),
  });
}

export const NOW = new Date("2026-12-09T12:00:00Z");

export async function makeDeps(over: Partial<ReviewDeps> = {}) {
  const { db } = await createTestDb();
  await insertUser(db, "alice", "1001");
  await insertUser(db, "bob", "1002");
  const mails: string[] = [];
  const mailer: Mailer = { send: async (m) => void mails.push(m.subject) };
  const deps: ReviewDeps = {
    db,
    mailer,
    now: () => NOW,
    content,
    sim: simEngine,
    models: {
      reviewer: { model: textModel("{}"), id: "claude-haiku-5-5" },
      grader: { model: textModel("{}"), id: "gemini-3.1-flash-lite" },
    },
    ...over,
  };
  return { deps, mails };
}

export const alice = { id: "alice", githubId: "1001", login: "alice" };
export const bob = { id: "bob", githubId: "1002", login: "bob" };

// A streaming model whose calls play these steps in turn: a tool call or a text reply.
// One model step: tool calls (one or several in the same step), a text reply, an error part
// mid-stream, or a call that rejects outright. `delayMs` slows each chunk, for abort tests.
type Call = { tool: string; input: unknown };
type Step = Call | { calls: Call[] } | { text: string; delayMs?: number } | { error: string } | { reject: string };
export function streamModel(...steps: Step[]) {
  let i = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const n = i++;
      const s = steps[Math.min(n, steps.length - 1)];
      if ("reject" in s) throw new Error(s.reject);
      const start = { type: "stream-start" as const, warnings: [] };
      const calls = "calls" in s ? s.calls : "tool" in s ? [s] : [];
      const chunks =
        "error" in s
          ? [start, { type: "error" as const, error: new Error(s.error) }]
          : calls.length
            ? [
                start,
                ...calls.map((c, k) => ({ type: "tool-call" as const, toolCallId: `call-${n}-${k}`, toolName: c.tool, input: JSON.stringify(c.input) })),
                { type: "finish" as const, finishReason: { unified: "tool-calls" as const, raw: undefined }, usage: usage(1_000, 50) },
              ]
            : [
                start,
                { type: "text-start" as const, id: "t" },
                { type: "text-delta" as const, id: "t", delta: (s as { text: string }).text },
                { type: "text-end" as const, id: "t" },
                { type: "finish" as const, finishReason: { unified: "stop" as const, raw: undefined }, usage: usage(1_200, 80) },
              ];
      const delay = "delayMs" in s ? s.delayMs : undefined;
      // The branches are different unions of stream parts; the mock takes any of them.
      return { stream: simulateReadableStream({ chunks: chunks as never[], ...(delay ? { chunkDelayInMs: delay } : {}) }) };
    },
  });
}

// The UI message stream's events, parsed from its server-sent-event lines.
export async function uiEvents(res: Response): Promise<Record<string, unknown>[]> {
  const text = await res.text();
  return text
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)));
}
