import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { ApiFailure } from "@/src/auth/errors";
import { alice, bob, makeDeps, NOW } from "./__fixtures__/deps";
import { getOwnSession, getSubmittedSession, remainingToday, startSession } from "./sessions";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const ID = "test-book.1.counter";
const code = (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof ApiFailure ? e.code : String(e)));

describe("startSession", () => {
  it("gives a person 3 sessions a day and refuses the 4th with daily_limit", async () => {
    const { deps } = await makeDeps();
    const r = [];
    for (let i = 0; i < 3; i++) r.push((await startSession(deps, alice, false, ID)).remainingToday);
    expect(r).toEqual([2, 1, 0]);
    expect(await code(startSession(deps, alice, false, ID))).toBe("daily_limit");
    expect(await code(startSession(deps, bob, false, ID))).toBe("ok"); // per person
    const tomorrow = { ...deps, now: () => new Date(NOW.getTime() + 86_400_000) };
    expect(await code(startSession(tomorrow, alice, false, ID))).toBe("ok");
  });

  it("admits exactly 3 of 6 concurrent starts", async () => {
    const { deps } = await makeDeps();
    const r = await Promise.all(Array.from({ length: 6 }, () => code(startSession(deps, alice, false, ID))));
    expect(r.filter((x) => x === "ok")).toHaveLength(3);
    expect(await remainingToday(deps, "alice")).toBe(0);
  });

  it("does not limit the owner", async () => {
    const { deps } = await makeDeps();
    for (let i = 0; i < 5; i++) await startSession(deps, alice, true, ID);
  });

  it("refuses an unknown scenario with not_found", async () => {
    const { deps } = await makeDeps();
    expect(await code(startSession(deps, alice, false, "test-book.1.nope"))).toBe("not_found");
  });
});

describe("session lookups", () => {
  it("hides other people's sessions and refuses review before submit", async () => {
    const { deps } = await makeDeps();
    const { sessionId } = await startSession(deps, alice, false, ID);
    expect(await code(getOwnSession(deps.db, "bob", sessionId))).toBe("not_found");
    expect(await code(getSubmittedSession(deps.db, "alice", sessionId))).toBe("bad_request");
  });
});
