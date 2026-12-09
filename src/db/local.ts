// `next dev` without DATABASE_URL: a Postgres (PGlite) kept on disk, migrated on open. Only
// src/db/index.ts loads this, from a branch a production build drops, so PGlite never ships.
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./index";
import * as schema from "./schema";

export async function openLocalDb(
  dataDir: string,
  migrationsFolder = path.join(process.cwd(), "drizzle"),
): Promise<{ db: Db; client: PGlite }> {
  const client = await PGlite.create(dataDir, { extensions: { vector } });
  try {
    const db = drizzle({ client, schema });
    // Drizzle records applied migrations in the database, so reopening runs only new ones.
    await migrate(db, { migrationsFolder });
    return { db: db as unknown as Db, client };
  } catch (e) {
    await client.close();
    throw e;
  }
}
