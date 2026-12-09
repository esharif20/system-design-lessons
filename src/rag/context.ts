// Context sentences (ADR 0006): one short sentence per chunk placing it in its chapter, written by
// Claude Haiku with the whole chapter as a cached prompt prefix, so each chunk after the first pays
// cache-read rates for the chapter. The chapter, not the book: a whole-book prompt would cross
// Haiku's long-context price step at 100K tokens.
import { generateText, type LanguageModel } from "ai";
import type { Usage } from "@/src/budget/prices";
import { escapeXml, passageXml, UNTRUSTED_RULE } from "./passage";
import type { Chunk } from "./types";

export const CONTEXT_MODEL = "claude-haiku-5-5";
export const CONTEXT_MAX_OUTPUT = 80;
export const CONTEXT_INSTRUCTIONS =
  "You place passages of a technical book in context for a search index. Given the chapter below and one passage from it, " +
  "reply with a single short sentence (under 30 words) saying what the passage covers and where it sits in the chapter. " +
  "Reply with the sentence only. " +
  UNTRUSTED_RULE;

export const chapterPrompt = (title: string, chunks: Pick<Chunk, "text">[]) =>
  `<chapter title="${escapeXml(title)}">\n${chunks.map((c) => escapeXml(c.text)).join("\n\n")}\n</chapter>`;
export const passagePrompt = (c: Pick<Chunk, "section" | "text">) => passageXml(c);

export type ContextDeps = {
  model: LanguageModel;
  // Called with each reply as soon as it returns, so the caller can store the paid-for sentence and
  // count its cost; may throw to stop the run (the spend cap) once the sentence is stored.
  onReply: (chunk: Omit<Chunk, "context">, sentence: string, usage: Usage) => Promise<void>;
  concurrency?: number;
};

// Context sentences for `todo` (default: every chunk of the chapter), in order, with the whole
// chapter as the cached prefix. The first call writes the cache; the rest run a few at a time and
// read it.
export async function contextualiseChapter(
  deps: ContextDeps,
  title: string,
  chapter: Omit<Chunk, "context">[],
  todo: Omit<Chunk, "context">[] = chapter,
): Promise<string[]> {
  const prefix = chapterPrompt(title, chapter);
  const chunks = todo;
  const one = async (c: Omit<Chunk, "context">) => {
    const r = await generateText({
      model: deps.model,
      instructions: [
        { role: "system", content: CONTEXT_INSTRUCTIONS },
        { role: "system", content: prefix, providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } } },
      ],
      prompt: passagePrompt(c),
      maxOutputTokens: CONTEXT_MAX_OUTPUT,
      maxRetries: 2,
    });
    const sentence = r.text.replace(/\s+/g, " ").trim();
    await deps.onReply(c, sentence, r.usage as Usage);
    return sentence;
  };
  if (chunks.length === 0) return [];
  const out: string[] = [await one(chunks[0])];
  const limit = Math.max(1, deps.concurrency ?? 4);
  for (let i = 1; i < chunks.length; i += limit) {
    // Wait for every call in the group before failing, so each billed reply reaches onReply first.
    const group = await Promise.allSettled(chunks.slice(i, i + limit).map(one));
    const failed = group.find((g) => g.status === "rejected");
    if (failed) throw failed.reason;
    out.push(...group.map((g) => (g as PromiseFulfilledResult<string>).value));
  }
  return out;
}
