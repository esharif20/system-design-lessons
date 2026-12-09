// getDb() in `next dev` with no DATABASE_URL: PGlite in <cwd>/.pglite, kept across restarts.
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

type Local = { client: { close(): Promise<void> } };
const g = globalThis as { __sdlLocalDb?: Promise<Local> };

async function freshGetDb() {
  vi.resetModules();
  return (await import("./index")).getDb;
}

async function closeLocal() {
  await (await g.__sdlLocalDb)?.client.close();
  g.__sdlLocalDb = undefined;
}

afterEach(async () => {
  await closeLocal();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("getDb", () => {
  it("uses a PGlite file database in development and keeps its data across two instances", async () => {
    const root = process.cwd();
    const cwd = mkdtempSync(path.join(os.tmpdir(), "sdl-dev-"));
    try {
      symlinkSync(path.join(root, "drizzle"), path.join(cwd, "drizzle"));
      vi.spyOn(process, "cwd").mockReturnValue(cwd);
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("DATABASE_URL", "");

      const { schema } = await import("./index");
      const first = (await freshGetDb())();
      await first.insert(schema.user).values({ id: "u1", name: "u1", email: "u1@example.test" });
      await closeLocal();

      const second = (await freshGetDb())();
      expect(second).not.toBe(first);
      expect(await second.select({ id: schema.user.id }).from(schema.user)).toEqual([{ id: "u1" }]);
    } finally {
      await closeLocal();
      rmSync(cwd, { recursive: true, force: true });
    }
  }, 60_000);

  it("never opens a local database outside development", async () => {
    for (const env of ["production", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      vi.stubEnv("DATABASE_URL", "");
      const getDb = await freshGetDb();
      expect(g.__sdlLocalDb).toBeUndefined();
      expect(() => getDb()).toThrow("DATABASE_URL is not set");
    }
  });
});
