// Clarifying questions, answered only from the scenario's fact sheet. The prompt carries the fact
// answers and nothing else from hidden.json: no topics, bands or rubric.
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { ClarifyResponse, ScenarioHidden } from "@/src/contracts";
import { aiSession } from "@/src/db/schema";
import type { ReviewDeps } from "./deps";
import { callStructured } from "./model";
import { getOwnSession } from "./sessions";

export const CLARIFY_INSTRUCTIONS = `You answer a candidate's clarifying questions in a system design exercise.
Answer only from the facts listed in the prompt, in one or two plain sentences.
If no fact answers the question, say it isn't specified and that they should state an assumption.
Never invent numbers, never suggest a design, and never reveal facts the question did not ask about.
Return the ids of the facts you used in factIds (empty if none).`;

export function clarifyPrompt(hidden: ScenarioHidden, question: string): string {
  const facts = hidden.facts.map((f) => `- [${f.id}] ${f.answer}`).join("\n");
  return `Facts:\n${facts}\n\nQuestion:\n${question}`;
}

const ClarifyOutput = z.object({ answer: z.string().min(1).max(1000), factIds: z.array(z.string()) });

export async function clarify(deps: ReviewDeps, userId: string, owner: boolean, body: { sessionId: string; question: string }): Promise<ClarifyResponse> {
  const session = await getOwnSession(deps.db, userId, body.sessionId);
  const hidden = deps.content.hidden(session.scenarioId);
  const out = await callStructured(deps, {
    model: deps.models.reviewer,
    purpose: "clarify",
    userId,
    owner,
    instructions: CLARIFY_INSTRUCTIONS,
    prompt: clarifyPrompt(hidden, body.question),
    schema: ClarifyOutput,
    maxOutputTokens: 300,
  });
  // Keep only ids that exist, so a model slip cannot inflate the clarify score.
  const known = new Set(hidden.facts.map((f) => f.id));
  const factIds = [...new Set(out.factIds.filter((id) => known.has(id)))];
  if (factIds.length) {
    await deps.db
      .update(aiSession)
      .set({ factsAsked: sql`(select coalesce(jsonb_agg(distinct x), '[]'::jsonb) from jsonb_array_elements_text(${aiSession.factsAsked} || ${JSON.stringify(factIds)}::jsonb) as x)` })
      // Once Clarify is over (the missed list was shown) a question still gets its answer but earns nothing.
      .where(sql`${aiSession.id} = ${session.id} and ${aiSession.clarifyDoneAt} is null`);
  }
  return { answer: out.answer, factIds };
}
