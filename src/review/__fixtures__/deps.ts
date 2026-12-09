// Test dependencies: PGlite, a mailer that records, mock models and the simulator stub.
import { MockLanguageModelV4 } from "ai/test";
import type { Mailer } from "@/src/budget/alerts";
import { createTestDb, insertUser } from "@/src/db/testing";
import type { ReviewDeps } from "../deps";
import { simEngine } from "../simStub";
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
