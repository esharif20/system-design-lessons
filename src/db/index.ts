// The one database client. Production uses Neon's WebSocket driver, which supports the interactive
// transactions the ledger needs (the HTTP driver does not). Tests build their own PGlite database
// with createTestDb() and pass it in. Nothing here runs at import time.
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export { schema };

// `next dev` with no DATABASE_URL uses a PGlite database in .pglite/ (git-ignored), opened and
// migrated on first use. Opening is async, so callers await dbReady() once per request before
// getDb(); getSessionUser does. Next inlines NODE_ENV, so a production build drops this branch and
// its import. The state lives on globalThis because hot reloads re-run this module, and two PGlite
// instances on one data directory would corrupt it.
type LocalDb = Awaited<ReturnType<typeof import("./local").openLocalDb>>;
type LocalState = { opening: Promise<LocalDb>; open?: LocalDb };
const g = globalThis as { __sdlLocalDbState?: LocalState };
const usesLocalDb = () => process.env.NODE_ENV === "development" && !process.env.DATABASE_URL;

function openLocal(): LocalState {
  if (g.__sdlLocalDbState) return g.__sdlLocalDbState;
  const state: LocalState = {
    // The check is repeated here, in a form bundlers evaluate, so the import leaves production builds.
    opening: (process.env.NODE_ENV === "development" ? import("./local") : Promise.reject(new Error("dev only")))
      .then((m) => m.openLocalDb(path.join(process.cwd(), ".pglite")))
      .then(
        (local) => (state.open = local),
        (e) => {
          g.__sdlLocalDbState = undefined; // let the next request try again
          throw e;
        },
      ),
  };
  return (g.__sdlLocalDbState = state);
}

// Resolves once getDb() can take queries: at once outside `next dev`.
export async function dbReady(): Promise<void> {
  if (usesLocalDb()) await openLocal().opening;
}

let db: Db | undefined;
export function getDb(): Db {
  if (usesLocalDb()) {
    const local = openLocal().open;
    if (!local) throw new Error("The local database is still opening: await dbReady() first");
    return local.db;
  }
  if (!db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    db = drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as Db;
  }
  return db;
}
