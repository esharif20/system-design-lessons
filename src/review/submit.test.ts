import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { alice, makeDeps } from "./__fixtures__/deps";
import { graph } from "./__fixtures__/scenario";
import { getOwnSession, startSession } from "./sessions";
import { submit } from "./submit";
import { DataModel } from "@/src/contracts";
import { modelOf } from "./__fixtures__/modelScenario";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

describe("submit", () => {
  it("stores component notes for nodes in the graph only", async () => {
    const { deps } = await makeDeps();
    const { sessionId } = await startSession(deps, alice, false, "test-book.1.counter");
    await submit(deps.db, "alice", { sessionId, graph, notesMd: "n", componentNotes: { app: "Two instances.", gone: "Deleted node." }, estimates: {} });
    expect((await getOwnSession(deps.db, "alice", sessionId)).componentNotes).toEqual({ app: "Two instances." });
  });

  it("stores the data model when one is sent, and nothing when not (ADR 0009)", async () => {
    const { deps } = await makeDeps();
    const model = modelOf("reference");
    const a = await startSession(deps, alice, false, "test-book.1.counter");
    await submit(deps.db, "alice", { sessionId: a.sessionId, graph, notesMd: "", componentNotes: {}, estimates: {}, dataModel: DataModel.parse(model) });
    expect((await getOwnSession(deps.db, "alice", a.sessionId)).dataModel).toEqual(DataModel.parse(model));
    const b = await startSession(deps, alice, false, "test-book.1.counter");
    await submit(deps.db, "alice", { sessionId: b.sessionId, graph, notesMd: "", componentNotes: {}, estimates: {} });
    expect((await getOwnSession(deps.db, "alice", b.sessionId)).dataModel).toBeNull();
  });

  it("stores the guesses made before runs, and an empty list when none are sent (GH-58)", async () => {
    const { deps } = await makeDeps();
    const p = { graphHash: "h", testCaseId: "base", at: "2026-12-10T10:00:00Z", skipped: false, op: "read", guess: { nodeId: "app", p99Ms: 50 }, actual: { nodeId: "app", p99Ms: 400 } };
    const a = await startSession(deps, alice, false, "test-book.1.counter");
    await submit(deps.db, "alice", { sessionId: a.sessionId, graph, notesMd: "", componentNotes: {}, estimates: {}, predictions: [p] });
    expect((await getOwnSession(deps.db, "alice", a.sessionId)).predictions).toEqual([p]);
    const b = await startSession(deps, alice, false, "test-book.1.counter");
    await submit(deps.db, "alice", { sessionId: b.sessionId, graph, notesMd: "", componentNotes: {}, estimates: {} });
    expect((await getOwnSession(deps.db, "alice", b.sessionId)).predictions).toEqual([]);
  });
});
