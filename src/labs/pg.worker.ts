// PGlite in a Worker, kept open between runs. The engine is imported on the first message, so a page
// that never opens the lab downloads none of it.
import type { PGlite } from "@electric-sql/pglite";
import { explain, setIndexes, setupTable, type Explained } from "./pg";

export type PgRequest =
  | { id: number; type: "open"; table: string; rows: number }
  | { id: number; type: "run"; table: string; query: string; indexes: string[] };
export type PgReply =
  | { id: number; type: "ready"; loadMs: number; setupMs: number }
  | { id: number; type: "plan"; explained: Explained; indexMs: number }
  | { id: number; type: "error"; error: string };

let db: Promise<PGlite> | null = null;
let built = "";

self.onmessage = async (e: MessageEvent<PgRequest>) => {
  const m = e.data;
  try {
    let t = performance.now();
    db ??= import("@electric-sql/pglite").then(({ PGlite }) => PGlite.create());
    const pg = await db;
    if (m.type === "open") {
      const loadMs = performance.now() - t;
      t = performance.now();
      await setupTable(pg, m.table, m.rows);
      built = "";
      return self.postMessage({ id: m.id, type: "ready", loadMs, setupMs: performance.now() - t } satisfies PgReply);
    }
    // Rebuild indexes only when the set changed: building is the slow part.
    const key = JSON.stringify([m.table, [...m.indexes].sort()]);
    t = performance.now();
    if (key !== built) {
      await setIndexes(pg, m.table, m.indexes);
      built = key;
    }
    const indexMs = performance.now() - t;
    self.postMessage({ id: m.id, type: "plan", explained: await explain(pg, m.query), indexMs } satisfies PgReply);
  } catch (err) {
    self.postMessage({ id: m.id, type: "error", error: err instanceof Error ? err.message : String(err) } satisfies PgReply);
  }
};
