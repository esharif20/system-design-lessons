import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Db } from "@/src/db";
import { createTestDb } from "@/src/db/testing";

let testDb: Db;
vi.mock("@/src/db", async (orig) => ({ ...(await orig<typeof import("@/src/db")>()), getDb: () => testDb }));
vi.stubEnv("BETTER_AUTH_SECRET", "test-only-not-a-secret-0123456789abcdef");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

describe("POST /api/grade", () => {
  beforeAll(async () => {
    testDb = (await createTestDb()).db;
  });

  it("is auth_required without a session", async () => {
    const { POST } = await import("./route");
    const res = await POST(new Request("http://localhost:3000/api/grade", { method: "POST", body: JSON.stringify({ sessionId: "s1" }) }));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: "auth_required" });
  });
});
