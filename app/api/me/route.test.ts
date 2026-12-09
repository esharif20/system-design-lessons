// Runs the real Better Auth session lookup against PGlite: no cookie, no session.
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/src/db";
import { createTestDb } from "@/src/db/testing";

let testDb: Db;
vi.mock("@/src/db", async (orig) => ({ ...(await orig<typeof import("@/src/db")>()), getDb: () => testDb }));
vi.stubEnv("BETTER_AUTH_SECRET", "test-only-not-a-secret-0123456789abcdef");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

describe("GET /api/me", () => {
  beforeAll(async () => {
    testDb = (await createTestDb()).db;
  });

  it("returns signedIn false without a session", async () => {
    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost:3000/api/me"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedIn: false, owner: false });
  });
});
