// Tests only: an in-memory Postgres (PGlite) with the real migrations applied.
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { vi } from "vitest";
import type { Db } from "./index";
import * as schema from "./schema";

// PGlite boots a WebAssembly Postgres, which takes several seconds when test files run in parallel.
// Remove once vitest.config.ts sets testTimeout (asked of the Lead).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// Migrating is the slow part, so each test worker migrates once and every test starts from a copy
// of that data directory.
let template: Promise<Blob> | undefined;
async function migratedTemplate(): Promise<Blob> {
  const client = new PGlite();
  await migrate(drizzle({ client, schema }), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  const dump = await client.dumpDataDir("none");
  await client.close();
  return dump;
}

export async function createTestDb(): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite({ loadDataDir: await (template ??= migratedTemplate()) });
  return { db: drizzle({ client, schema }) as unknown as Db, client };
}

export async function insertUser(db: Db, id: string, githubId = `gh-${id}`) {
  await db.insert(schema.user).values({ id, name: id, email: `${id}@example.test`, githubId, login: id });
  return id;
}
