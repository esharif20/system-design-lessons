import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { ApiFailure } from "@/src/auth/errors";
import { ledger } from "@/src/db/schema";
import { alice, makeDeps, textModel } from "./__fixtures__/deps";
import { scenarioHidden } from "./__fixtures__/scenario";
import { clarify } from "./clarify";
import { missedFacts } from "./followUps";
import { getOwnSession, startSession } from "./sessions";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const ID = "test-book.1.counter";

async function setup(...answers: string[]) {
  const model = textModel(...answers);
  const { deps } = await makeDeps();
  deps.models.reviewer = { model, id: "claude-haiku-5-5" };
  const { sessionId } = await startSession(deps, alice, false, ID);
  return { deps, model, sessionId };
}

describe("clarify", () => {
  // GH-87 review #1: once the missed list has been shown, Clarify is over and asking earns nothing.
  it("stops crediting facts once Clarify is over", async () => {
    const { deps, sessionId } = await setup(JSON.stringify({ answer: "a", factIds: ["traffic"] }), JSON.stringify({ answer: "b", factIds: ["retention"] }));
    await clarify(deps, "alice", false, { sessionId, question: "How much traffic?" });
    await missedFacts(deps, "alice", { sessionId });
    const res = await clarify(deps, "alice", false, { sessionId, question: "How long do we keep it?" });
    expect(res.answer).toBe("b");
    expect((await getOwnSession(deps.db, "alice", sessionId)).factsAsked).toEqual(["traffic"]);
  });

  it("answers from the fact sheet, records the facts used and keeps only real ids", async () => {
    const { deps, sessionId } = await setup(JSON.stringify({ answer: "About 1,000 views a second at peak.", factIds: ["traffic", "invented"] }));
    const res = await clarify(deps, "alice", false, { sessionId, question: "How much traffic?" });
    expect(res).toEqual({ answer: "About 1,000 views a second at peak.", factIds: ["traffic"] });
    expect((await getOwnSession(deps.db, "alice", sessionId)).factsAsked).toEqual(["traffic"]);
  });

  it("merges facts across questions without duplicates", async () => {
    const { deps, sessionId } = await setup(
      JSON.stringify({ answer: "a", factIds: ["traffic"] }),
      JSON.stringify({ answer: "b", factIds: ["traffic", "retention"] }),
    );
    await clarify(deps, "alice", false, { sessionId, question: "q1" });
    await clarify(deps, "alice", false, { sessionId, question: "q2" });
    expect((await getOwnSession(deps.db, "alice", sessionId)).factsAsked.sort()).toEqual(["retention", "traffic"]);
  });

  it("puts only the fact answers in the prompt, never the rubric, topics or bands", async () => {
    const { deps, model, sessionId } = await setup(JSON.stringify({ answer: "x", factIds: [] }));
    await clarify(deps, "alice", false, { sessionId, question: "What is the retention?" });
    const prompt = JSON.stringify(model.doGenerateCalls[0].prompt);
    for (const f of scenarioHidden.facts) expect(prompt).toContain(f.answer);
    expect(prompt).not.toContain("RUBRIC-SECRET");
    for (const f of scenarioHidden.facts) expect(prompt).not.toContain(f.topic);
    for (const b of scenarioHidden.estimateBands) {
      expect(prompt).not.toContain(String(b.low));
      expect(prompt).not.toContain(String(b.high));
    }
  });

  it("goes through the ledger and settles the exact cost", async () => {
    const { deps, sessionId } = await setup(JSON.stringify({ answer: "x", factIds: [] }));
    await clarify(deps, "alice", false, { sessionId, question: "q" });
    const rows = await deps.db.select().from(ledger);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ purpose: "clarify", status: "settled", costMicros: 20 }); // 100 x 0.1 + 20 x 0.5
    expect(rows[0].reservedMicros).toBeGreaterThan(20);
  });

  it("turns malformed model output into upstream_error and still settles", async () => {
    const { deps, sessionId } = await setup("not json at all");
    const err = await clarify(deps, "alice", false, { sessionId, question: "q" }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiFailure);
    expect(err.code).toBe("upstream_error");
    const [row] = await deps.db.select().from(ledger);
    expect(row.status).toBe("settled");
  });
});
