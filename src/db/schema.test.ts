import { beforeAll, describe, expect, it } from "vitest";
import { warmTestDb, WARM_MS } from "@/src/db/testing";
import { createTestDb, insertUser } from "./testing";
import { aiSession, ledger } from "./schema";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

describe("schema", () => {
  it("migrates into a fresh Postgres and creates every table", async () => {
    const { client } = await createTestDb();
    const res = await client.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
    );
    expect(res.rows.map((r) => r.table_name)).toEqual(
      expect.arrayContaining(["account", "ai_session", "alert_log", "ledger", "session", "user", "verification"]),
    );
  });

  it("stores microdollars as exact integers and fills jsonb defaults", async () => {
    const { db } = await createTestDb();
    await insertUser(db, "u1");
    await db.insert(ledger).values({ id: "r1", userId: "u1", purpose: "review", model: "m", reservedMicros: 9_007_199_254 });
    const [r] = await db.select().from(ledger);
    expect(r.reservedMicros).toBe(9_007_199_254);
    expect(r.status).toBe("reserved");
    await db.insert(aiSession).values({ id: "s1", userId: "u1", scenarioId: "ddia-1e.1.x", day: "2026-12-09" });
    const [s] = await db.select().from(aiSession);
    expect(s.factsAsked).toEqual([]);
    expect(s.transcript).toEqual([]);
  });

  it("allows one row per GitHub identity", async () => {
    const { db } = await createTestDb();
    await insertUser(db, "u1", "123");
    await expect(insertUser(db, "u2", "123")).rejects.toThrow();
  });
});
