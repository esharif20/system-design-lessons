// The database the book index lives in. With DATABASE_URL set, the app's Neon database. Without it
// (next dev and the local CLIs) a PGlite database of its own in RAG_PGLITE_DIR, default
// <cwd>/.pglite-rag: separate from the dev server's .pglite, because two PGlite instances on one
// directory corrupt it. Never PGlite in production. Opened once per process, and by one process at a
// time: a lock file beside the directory (lock.ts) makes a second opener fail with "index busy".
//
// Accepted for local dev only (review F1): without DATABASE_URL, ingest, eval and cite spend is
// recorded in this database's ledger, which the app's caps never read; each run prints its total so
// the owner can log it. On Neon the index and the ledger are one database, so the caps see it.
import path from "node:path";
import { getDb, type Db } from "@/src/db";

import { acquireLock } from "./lock";

type Local = { db: Db; close: () => Promise<void> };
const g = globalThis as { __sdlRagDb?: Promise<Local> };

export const ragPgliteDir = (env: Record<string, string | undefined> = process.env) =>
  path.resolve(env.RAG_PGLITE_DIR || path.join(process.cwd(), ".pglite-rag"));

export async function ragDb(): Promise<Db> {
  if (process.env.DATABASE_URL) return getDb();
  // Next inlines NODE_ENV, so a production build drops this import and PGlite with it.
  g.__sdlRagDb ??= (process.env.NODE_ENV !== "production" ? import("@/src/db/local") : Promise.reject(new Error("DATABASE_URL is not set")))
    .then(async (m) => {
      const dir = ragPgliteDir();
      const release = acquireLock(`${dir}.lock`);
      process.once("exit", release);
      try {
        const { db, client } = await m.openLocalDb(dir);
        return { db, close: () => client.close().finally(release) };
      } catch (e) {
        release();
        throw e;
      }
    })
    .then(
      (local) => local,
      (e) => {
        g.__sdlRagDb = undefined; // let the next call try again
        throw e;
      },
    );
  return (await g.__sdlRagDb).db;
}

// For the CLIs: lets the process exit cleanly. Neon's pool needs no closing for a one-shot script.
export async function closeRagDb(): Promise<void> {
  const local = g.__sdlRagDb;
  g.__sdlRagDb = undefined;
  if (local) await (await local).close();
}
