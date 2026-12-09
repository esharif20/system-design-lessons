// getDb() in `next dev` with no DATABASE_URL: PGlite in <cwd>/.pglite, kept across restarts.
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

type Local = { client: { close(): Promise<void> } };
const g = globalThis as { __sdlLocalDbState?: { opening: Promise<Local> } };

async function freshDbModule() {
  vi.resetModules();
  return import("./index");
}

async function closeLocal() {
  const local = await g.__sdlLocalDbState?.opening.catch(() => undefined);
  await local?.client.close();
  g.__sdlLocalDbState = undefined;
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

      const m1 = await freshDbModule();
      expect(g.__sdlLocalDbState).toBeUndefined(); // importing opens nothing
      const ready = m1.dbReady();
      expect(() => m1.getDb()).toThrow("still opening");
      await ready;
      const first = m1.getDb();
      await first.insert(m1.schema.user).values({ id: "u1", name: "u1", email: "u1@example.test" });
      await closeLocal();

      const m2 = await freshDbModule();
      await m2.dbReady();
      const second = m2.getDb();
      expect(second).not.toBe(first);
      expect(await second.select({ id: m2.schema.user.id }).from(m2.schema.user)).toEqual([{ id: "u1" }]);
    } finally {
      await closeLocal();
      rmSync(cwd, { recursive: true, force: true });
    }
  }, 60_000);

  it("never opens a local database outside development", async () => {
    for (const env of ["production", "test"]) {
      vi.stubEnv("NODE_ENV", env);
      vi.stubEnv("DATABASE_URL", "");
      const { dbReady, getDb } = await freshDbModule();
      await dbReady();
      expect(g.__sdlLocalDbState).toBeUndefined();
      expect(() => getDb()).toThrow("DATABASE_URL is not set");
    }
  });
});
