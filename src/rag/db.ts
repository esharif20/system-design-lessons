// The database the book index lives in. With DATABASE_URL set, the app's Neon database. Without it
// (next dev and the local CLIs) a PGlite database of its own in RAG_PGLITE_DIR, default
// <cwd>/.pglite-rag: separate from the dev server's .pglite, because two PGlite instances on one
// directory corrupt it. Never PGlite in production. Opened once per process.
import path from "node:path";
import { getDb, type Db } from "@/src/db";

type Local = { db: Db; close: () => Promise<void> };
const g = globalThis as { __sdlRagDb?: Promise<Local> };

export const ragPgliteDir = (env: Record<string, string | undefined> = process.env) =>
  path.resolve(env.RAG_PGLITE_DIR || path.join(process.cwd(), ".pglite-rag"));

export async function ragDb(): Promise<Db> {
  if (process.env.DATABASE_URL) return getDb();
  // Next inlines NODE_ENV, so a production build drops this import and PGlite with it.
  g.__sdlRagDb ??= (process.env.NODE_ENV !== "production" ? import("@/src/db/local") : Promise.reject(new Error("DATABASE_URL is not set")))
    .then((m) => m.openLocalDb(ragPgliteDir()))
    .then(
      ({ db, client }) => ({ db, close: () => client.close() }),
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
