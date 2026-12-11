import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { probe, ROWS } from "./pg";

describe("Postgres lab", () => {
  it("reads every row without the index and only the matches with it, the same each run", async () => {
    const db = await PGlite.create();
    const r = await probe(db);
    await db.close();

    expect(r.without.runs[0]).toMatchObject({ nodes: ["Seq Scan"], rowsReturned: 20, rowsRead: ROWS });
    expect(r.with.runs[0].nodes.join()).toMatch(/Index|Bitmap/);
    expect(r.with.runs[0]).toMatchObject({ rowsReturned: 20, rowsRead: 20 });
    expect(r.with.runs[0].buffers).toBeLessThan(r.without.runs[0].buffers / 10);
    expect(r.without.identical && r.with.identical).toBe(true);
    expect(r.with.rows).toBe(r.without.rows);
  });
});
