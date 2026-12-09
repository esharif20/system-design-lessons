import { beforeAll, afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { schema } from "@/src/db";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";
import { DEV_OWNER_ID, devAutoSignIn, devOwner, getSessionUser, isOwner } from "./index";
import { meResponse } from "./me";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

describe("isOwner", () => {
  it("is true only for the owner's GitHub id", () => {
    expect(isOwner({ id: "a", githubId: "123" }, "123")).toBe(true);
    expect(isOwner({ id: "b", githubId: "124" }, "123")).toBe(false);
    expect(isOwner({ id: "c", githubId: null, login: "123" }, "123")).toBe(false);
    expect(isOwner(null, "123")).toBe(false);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("makes nobody the owner when OWNER_GITHUB_ID is unset or empty", () => {
    vi.stubEnv("OWNER_GITHUB_ID", undefined);
    expect(isOwner({ id: "a", githubId: "123" })).toBe(false);
    vi.stubEnv("OWNER_GITHUB_ID", "");
    expect(isOwner({ id: "a", githubId: "123" })).toBe(false);
    expect(isOwner({ id: "a", githubId: "" })).toBe(false);
  });

  it("reads OWNER_GITHUB_ID from the environment and compares it exactly", () => {
    vi.stubEnv("OWNER_GITHUB_ID", "123");
    expect(isOwner({ id: "a", githubId: "123" })).toBe(true);
    vi.stubEnv("OWNER_GITHUB_ID", " 123"); // a stray space denies rather than guesses
    expect(isOwner({ id: "a", githubId: "123" })).toBe(false);
  });
});

describe("dev auto sign-in", () => {
  afterEach(() => vi.unstubAllEnvs());

  const local = "localhost:3000";

  it("is on only in development, and DEV_AUTO_SIGNIN=off turns it off", () => {
    expect(devAutoSignIn({ NODE_ENV: "development" }, local)).toBe(true);
    expect(devAutoSignIn({ NODE_ENV: "development", DEV_AUTO_SIGNIN: "off" }, local)).toBe(false);
    for (const NODE_ENV of ["production", "test", undefined, "Development", "development "]) {
      expect(devAutoSignIn({ NODE_ENV }, local)).toBe(false);
      expect(devAutoSignIn({ NODE_ENV, DEV_AUTO_SIGNIN: "on" }, local)).toBe(false);
    }
  });

  it("is off on Vercel even when NODE_ENV says development", () => {
    for (const env of [{ VERCEL: "1" }, { VERCEL_ENV: "production" }, { VERCEL_ENV: "preview" }]) {
      expect(devAutoSignIn({ NODE_ENV: "development", ...env }, local)).toBe(false);
    }
  });

  it("is on only for a request to the loopback host", () => {
    for (const host of ["localhost", "localhost:3000", "127.0.0.1:3000", "[::1]:3000"]) expect(devAutoSignIn({ NODE_ENV: "development" }, host)).toBe(true);
    for (const host of [null, undefined, "", "example.com", "localhost.example.com", "127.0.0.1.nip.io", "10.0.0.5:3000"]) {
      expect(devAutoSignIn({ NODE_ENV: "development" }, host)).toBe(false);
    }
  });

  it("does not make a request to another host the owner", async () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(await getSessionUser(new Headers({ host: "sdm.example.com" }))).toBeNull();
  });

  it("never signs anyone in under production or test, even with the flag on", async () => {
    vi.stubEnv("OWNER_GITHUB_ID", "123");
    vi.stubEnv("DEV_AUTO_SIGNIN", "on");
    for (const env of ["production", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      expect(devAutoSignIn(process.env, "localhost:3000")).toBe(false);
      expect(await getSessionUser(new Headers())).toBeNull();
    }
  });

  it("makes the dev user the owner and gives it a user row", async () => {
    const { db } = await createTestDb();
    vi.stubEnv("OWNER_GITHUB_ID", "123");
    const user = await devOwner(db);
    expect(isOwner(user)).toBe(true);
    expect(meResponse(user, "123")).toEqual({ signedIn: true, owner: true, login: "dev-owner" });
    await devOwner(db); // a second request finds the row already there
    const rows = await db.select().from(schema.user).where(eq(schema.user.id, DEV_OWNER_ID));
    expect(rows).toHaveLength(1);
  });

  it("is nobody's owner when OWNER_GITHUB_ID is unset", async () => {
    const { db } = await createTestDb();
    vi.stubEnv("OWNER_GITHUB_ID", "");
    expect(isOwner(await devOwner(db))).toBe(false);
  });
});
