// The one database client. Production uses Neon's WebSocket driver, which supports the interactive
// transactions the ledger needs (the HTTP driver does not). Tests build their own PGlite database
// with createTestDb() and pass it in; nothing here runs at import time.
import { Pool } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

let db: Db | undefined;
export function getDb(): Db {
  if (!db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    db = drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as Db;
  }
  return db;
}
