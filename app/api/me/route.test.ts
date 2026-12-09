// Runs the real Better Auth session lookup against PGlite: no cookie, no session.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ERROR_STATUS } from "@/src/contracts";
import type { Db } from "@/src/db";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

let testDb: Db;
vi.mock("@/src/db", async (orig) => ({ ...(await orig<typeof import("@/src/db")>()), getDb: () => testDb }));
vi.stubEnv("BETTER_AUTH_SECRET", "test-only-not-a-secret-0123456789abcdef");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

describe("GET /api/me", () => {
  beforeAll(async () => {
    testDb = (await createTestDb()).db;
  });
  afterEach(() => vi.restoreAllMocks());

  it("returns signedIn false without a session", async () => {
    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost:3000/api/me", { headers: { host: "localhost:3000" } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedIn: false, owner: false });
  });

  it("says signedIn and owner for the dev user under next dev, and not with DEV_AUTO_SIGNIN=off", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DATABASE_URL", "postgres://unused.invalid/db"); // getDb is mocked; open no local database
    vi.stubEnv("OWNER_GITHUB_ID", "123");
    const { GET } = await import("./route");
    try {
      const res = await GET(new Request("http://localhost:3000/api/me", { headers: { host: "localhost:3000" } }));
      expect(await res.json()).toEqual({ signedIn: true, owner: true, login: "dev-owner" });
      vi.stubEnv("DEV_AUTO_SIGNIN", "off");
      const off = await GET(new Request("http://localhost:3000/api/me", { headers: { host: "localhost:3000" } }));
      expect(await off.json()).toEqual({ signedIn: false, owner: false });
    } finally {
      vi.stubEnv("NODE_ENV", "test");
      vi.stubEnv("DEV_AUTO_SIGNIN", undefined);
      vi.stubEnv("DATABASE_URL", undefined);
    }
  });

  it("answers an unexpected failure with 500, a contract error code and no details", async () => {
    const auth = await import("@/src/auth");
    vi.spyOn(auth, "getSessionUser").mockRejectedValue(new Error("connection to db-secret-host failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { GET } = await import("./route");
    const res = await GET(new Request("http://localhost:3000/api/me", { headers: { host: "localhost:3000" } }));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(text).not.toContain("db-secret-host");
    expect(text).not.toContain("stack");
    expect(Object.keys(ERROR_STATUS)).toContain(JSON.parse(text).error);
  });
});
