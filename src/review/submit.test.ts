import { describe, expect, it } from "vitest";
import { alice, makeDeps } from "./__fixtures__/deps";
import { graph } from "./__fixtures__/scenario";
import { getOwnSession, startSession } from "./sessions";
import { submit } from "./submit";

describe("submit", () => {
  it("stores component notes for nodes in the graph only", async () => {
    const { deps } = await makeDeps();
    const { sessionId } = await startSession(deps, alice, false, "test-book.1.counter");
    await submit(deps.db, "alice", { sessionId, graph, notesMd: "n", componentNotes: { app: "Two instances.", gone: "Deleted node." }, estimates: {} });
    expect((await getOwnSession(deps.db, "alice", sessionId)).componentNotes).toEqual({ app: "Two instances." });
  });
});
