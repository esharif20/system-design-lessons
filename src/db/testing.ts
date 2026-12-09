// Tests only: an in-memory Postgres (PGlite) with the real migrations applied.
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "./index";
import * as schema from "./schema";

export async function createTestDb(): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite();
  const pg = drizzle({ client, schema });
  await migrate(pg, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return { db: pg as unknown as Db, client };
}

export async function insertUser(db: Db, id: string, githubId = `gh-${id}`) {
  await db.insert(schema.user).values({ id, name: id, email: `${id}@example.test`, githubId, login: id });
  return id;
}
