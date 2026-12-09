// The one database client. Production uses Neon's WebSocket driver, which supports the interactive
// transactions the ledger needs (the HTTP driver does not). Tests build their own PGlite database
// with createTestDb() and pass it in. Outside `next dev` nothing here runs at import time.
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

// `next dev` with no DATABASE_URL opens a PGlite database in .pglite/ (git-ignored) once the module
// is first imported. Next inlines NODE_ENV, so a production build drops this branch and its import.
// The promise lives on globalThis because hot reloads re-run this module, and two PGlite instances
// on one data directory would corrupt it.
type LocalDb = Awaited<ReturnType<typeof import("./local").openLocalDb>>;
const g = globalThis as { __sdlLocalDb?: Promise<LocalDb> };
const localDb: Db | undefined =
  process.env.NODE_ENV === "development" && !process.env.DATABASE_URL
    ? (
        await (g.__sdlLocalDb ??= import("./local")
          .then((m) => m.openLocalDb(path.join(process.cwd(), ".pglite")))
          .catch((e) => {
            g.__sdlLocalDb = undefined;
            throw e;
          }))
      ).db
    : undefined;

let db: Db | undefined;
export function getDb(): Db {
  if (localDb) return localDb;
  if (!db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    db = drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as Db;
  }
  return db;
}
