import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, insertUser, warmTestDb, WARM_MS } from "@/src/db/testing";
import { attempt, mastery, user } from "@/src/db/schema";
import { readProgressRoute, saveProgressRoute, type ProgressCtx } from "@/src/progress/routes";
import type { AttemptInput } from "@/src/progress/types";

beforeAll(warmTestDb, WARM_MS);

async function setup(signedIn = true) {
  const { db } = await createTestDb();
  await insertUser(db, "u1");
  const ctx: ProgressCtx = { db: () => db, getUser: async () => (signedIn ? ({ id: "u1" } as never) : null) };
  return { db, ctx };
}
const post = (body: unknown) => new Request("http://test/api/progress", { method: "POST", body: JSON.stringify(body) });
const get = () => new Request("http://test/api/progress");
const one = (n: number, over: Partial<AttemptInput> = {}): AttemptInput => ({ id: `attempt-${n}`, itemKind: "problem", itemId: "one-database-melts", patternIds: ["P3", "P2"], seed: 0, passed: true, ms: 5000, createdAt: `2026-12-0${n}T10:00:00.000Z`, ...over });

describe("/api/progress", () => {
  it("needs a sign-in to read or write", async () => {
    const { ctx } = await setup(false);
    expect((await readProgressRoute(get(), ctx)).status).toBe(401);
    expect((await saveProgressRoute(post({ attempts: [one(1)] }), ctx)).status).toBe(401);
  });

  it("refuses a bad body and more than 20 attempts", async () => {
    const { ctx } = await setup();
    expect((await saveProgressRoute(post({ attempts: [] }), ctx)).status).toBe(400);
    expect((await saveProgressRoute(post({ attempts: [one(1, { patternIds: ["P99" as never] })] }), ctx)).status).toBe(400);
    expect((await saveProgressRoute(post({ attempts: Array.from({ length: 21 }, (_, i) => one(1, { id: `attempt-x${i}` })) }), ctx)).status).toBe(400);
  });

  it("stores attempts once, moves each pattern, and reads them back", async () => {
    const { db, ctx } = await setup();
    const body = { attempts: [one(2), one(1, { passed: false })] };
    expect((await saveProgressRoute(post(body), ctx)).status).toBe(200);
    await saveProgressRoute(post(body), ctx); // sent twice
    expect(await db.select().from(attempt)).toHaveLength(2);
    const rows = (await (await readProgressRoute(get(), ctx)).json()).mastery as { patternId: string; fsrs: { reps: number }; lastSeen: string }[];
    expect(rows.map((r) => [r.patternId, r.fsrs.reps]).sort()).toEqual([["P2", 2], ["P3", 2]]);
    expect(rows[0].lastSeen).toBe("2026-12-02T10:00:00.000Z");
  });

  it("keeps the hints used, 0 when none are sent, and refuses a rung that does not exist", async () => {
    const { db, ctx } = await setup();
    await saveProgressRoute(post({ attempts: [one(1), one(2, { hints: 4 })] }), ctx);
    const rows = await db.select().from(attempt);
    expect(rows.map((r) => [r.id, r.hints]).sort()).toEqual([["attempt-1", 0], ["attempt-2", 4]]);
    expect((await saveProgressRoute(post({ attempts: [one(3, { hints: 6 })] }), ctx)).status).toBe(400);
  });

  it("brings a pass on the third hint back no later than a pass without hints", async () => {
    const due = async (hints: number) => {
      const { ctx } = await setup();
      await saveProgressRoute(post({ attempts: [one(1, { hints })] }), ctx);
      return (await (await readProgressRoute(get(), ctx)).json()).mastery[0].dueAt as string;
    };
    expect((await due(3)) < (await due(0))).toBe(true);
  });

  it("deletes progress with the user", async () => {
    const { db, ctx } = await setup();
    await saveProgressRoute(post({ attempts: [one(1)] }), ctx);
    await db.delete(user);
    expect(await db.select().from(attempt)).toHaveLength(0);
    expect(await db.select().from(mastery)).toHaveLength(0);
  });
});

describe("/api/progress: review findings", () => {
  const read = async (ctx: ProgressCtx) => (await (await readProgressRoute(get(), ctx)).json()).mastery as { patternId: string; pKnown: number; fsrs: { reps: number }; lastSeen: string }[];

  it("accepts an attempt older than the saved review, without moving lastSeen back", async () => {
    const { db, ctx } = await setup();
    await saveProgressRoute(post({ attempts: [one(9)] }), ctx);
    const res = await saveProgressRoute(post({ attempts: [one(1)] }), ctx);
    expect(res.status).toBe(200);
    expect(await db.select().from(attempt)).toHaveLength(2);
    expect((await read(ctx)).map((m) => [m.fsrs.reps, m.lastSeen])).toEqual([[2, "2026-12-09T10:00:00.000Z"], [2, "2026-12-09T10:00:00.000Z"]]);
  });

  it("takes the patterns from the item, not from the browser", async () => {
    const { ctx } = await setup();
    await saveProgressRoute(post({ attempts: [one(1, { patternIds: ["P1", "P1", "P1", "P1"] })] }), ctx);
    expect((await read(ctx)).map((m) => [m.patternId, m.fsrs.reps]).sort()).toEqual([["P2", 1], ["P3", 1]]);
  });

  it("ignores items that do not exist, and counts a repeated id once", async () => {
    const { db, ctx } = await setup();
    const res = await saveProgressRoute(post({ attempts: [one(1, { itemId: "nope" }), one(2), one(2), one(3, { itemKind: "capstone", itemId: "ddia-1e.1.nope" })] }), ctx);
    expect(res.status).toBe(200);
    expect(await db.select().from(attempt)).toHaveLength(1);
    expect((await read(ctx)).map((m) => m.fsrs.reps)).toEqual([1, 1]);
  });

  it("knows the chapter scenarios", async () => {
    const { ctx } = await setup();
    await saveProgressRoute(post({ attempts: [one(1, { itemKind: "capstone", itemId: "ddia-1e.1.home-timeline", patternIds: [] })] }), ctx);
    expect((await read(ctx)).map((m) => m.patternId).sort()).toEqual(["P3", "P4"]);
  });
});
