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

  it("deletes progress with the user", async () => {
    const { db, ctx } = await setup();
    await saveProgressRoute(post({ attempts: [one(1)] }), ctx);
    await db.delete(user);
    expect(await db.select().from(attempt)).toHaveLength(0);
    expect(await db.select().from(mastery)).toHaveLength(0);
  });
});
