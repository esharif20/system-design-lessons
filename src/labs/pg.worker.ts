// PGlite in a Worker. The engine is imported on the first message, so a page that never runs the lab
// downloads none of it.
import { probe, type PgResult } from "./pg";

export type PgReply = { type: "ready"; loadMs: number } | { type: "result"; result: PgResult } | { type: "error"; error: string };

self.onmessage = async () => {
  try {
    const t = performance.now();
    const { PGlite } = await import("@electric-sql/pglite");
    const db = await PGlite.create();
    self.postMessage({ type: "ready", loadMs: performance.now() - t } satisfies PgReply);
    self.postMessage({ type: "result", result: await probe(db) } satisfies PgReply);
    await db.close();
  } catch (err) {
    self.postMessage({ type: "error", error: err instanceof Error ? err.message : String(err) } satisfies PgReply);
  }
};
