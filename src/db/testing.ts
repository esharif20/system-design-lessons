// Tests only: an in-memory Postgres (PGlite, with pgvector) with the real migrations applied.
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./index";
import * as schema from "./schema";

// Migrating is the slow part, so each test worker migrates once and every test starts from a copy
// of that data directory.
let template: Promise<Blob> | undefined;
async function migratedTemplate(): Promise<Blob> {
  const client = new PGlite({ extensions: { vector } });
  await migrate(drizzle({ client, schema }), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  const dump = await client.dumpDataDir("none");
  await client.close();
  return dump;
}

// Booting PGlite compiles its WASM and the first boot migrates; with three builders' suites on one
// machine that first cost reached 30-45 s and landed in whichever hook or test came first. Files that
// use a database call this from beforeAll with WARM_MS, so the cost has its own generous timeout and
// each test's database is only a copy of the warm template.
export const WARM_MS = 180_000;
export async function warmTestDb(): Promise<void> {
  const { client } = await createTestDb();
  await client.close();
}

// Pass a logger to see the SQL a service sends (PGlite has one connection, so tests that need to
// show locking check the statements rather than a race).
export async function createTestDb(logger?: { logQuery(query: string, params: unknown[]): void }): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite({ loadDataDir: await (template ??= migratedTemplate()), extensions: { vector } });
  return { db: drizzle({ client, schema, ...(logger ? { logger } : {}) }) as unknown as Db, client };
}

// A user with a GitHub account row, as a real sign-in would leave them.
export async function insertUser(db: Db, id: string, githubId = `gh-${id}`) {
  await db.insert(schema.user).values({ id, name: id, email: `${id}@example.test`, login: id });
  await db.insert(schema.account).values({ id: `acc-${id}`, userId: id, providerId: "github", accountId: githubId });
  return id;
}
