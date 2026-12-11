import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { explain, INDEX, parseIndex, QUERY, readPlan, ROWS, setIndexes, setupTable } from "./pg";

let db: PGlite;
beforeAll(async () => {
  db = await PGlite.create();
}, 30_000);
afterAll(() => db.close());

describe("Postgres lab: orders", () => {
  beforeAll(() => setupTable(db, "orders", ROWS), 30_000);

  it("reads every row without the index and only the matches with it, the same each run", async () => {
    await setIndexes(db, "orders", []);
    const seq = await explain(db, QUERY);
    expect(seq).toMatchObject({ nodes: ["Seq Scan"], rowsReturned: 20, rowsRead: ROWS, indexesUsed: [] });
    await setIndexes(db, "orders", [INDEX]);
    const a = await explain(db, QUERY);
    const b = await explain(db, QUERY);
    expect(a.nodes.join()).toMatch(/Index/);
    expect(a).toMatchObject({ rowsReturned: 20, rowsRead: 20, indexesUsed: ["orders_customer_id"] });
    expect(a.pages).toBeLessThan(seq.pages / 10);
    expect({ ...a, ms: 0 }).toEqual({ ...b, ms: 0 });
  });

  it("answers from a covering index without the table", async () => {
    const q = "SELECT created_at, total_pence FROM orders WHERE customer_id = 42 ORDER BY created_at DESC";
    await setIndexes(db, "orders", ["CREATE INDEX orders_cust_date ON orders (customer_id, created_at) INCLUDE (total_pence)"]);
    const r = await explain(db, q);
    expect(r.nodes).toContain("Index Only Scan");
    expect(r.plan.children.length + (r.plan.node === "Index Only Scan" ? 1 : 0)).toBeGreaterThan(0);
  });

  it("drops indexes it did not just build", async () => {
    await setIndexes(db, "orders", [INDEX]);
    await setIndexes(db, "orders", []);
    expect((await explain(db, QUERY)).nodes).toEqual(["Seq Scan"]);
  });
});

describe("Postgres lab: range scans", () => {
  const range = "SELECT key, plays FROM kitties WHERE key BETWEEN 'kitty01000' AND 'kitty01999'";
  beforeAll(() => setupTable(db, "kitties", 100_000), 30_000);

  it("cannot use a hash index for a range, and a B-tree reads only the range", async () => {
    await setIndexes(db, "kitties", ["CREATE INDEX kitties_hash ON kitties USING hash (key)"]);
    const hash = await explain(db, range);
    expect(hash).toMatchObject({ nodes: ["Seq Scan"], rowsReturned: 1_000, rowsRead: 100_000 });
    await setIndexes(db, "kitties", ["CREATE INDEX kitties_key ON kitties (key)"]);
    const tree = await explain(db, range);
    expect(tree).toMatchObject({ rowsReturned: 1_000, rowsRead: 1_000, indexesUsed: ["kitties_key"] });
  });
});

describe("Postgres lab: a map rectangle", () => {
  const box = "SELECT id FROM restaurants WHERE lat BETWEEN 51.5 AND 51.52 AND lng BETWEEN -0.2 AND -0.17 AND point(lng, lat) <@ box(point(-0.2, 51.5), point(-0.17, 51.52))";
  beforeAll(() => setupTable(db, "restaurants", 200_000), 30_000);

  it("reads a latitude band with one column, and only the rectangle with an R-tree", async () => {
    await setIndexes(db, "restaurants", ["CREATE INDEX restaurants_lat ON restaurants (lat)"]);
    const band = await explain(db, box);
    await setIndexes(db, "restaurants", ["CREATE INDEX restaurants_geo ON restaurants USING gist (point(lng, lat))"]);
    const rect = await explain(db, box);
    expect(band).toMatchObject({ rowsRead: 10_000, rowsReturned: 498 });
    expect(rect.rowsReturned).toBe(band.rowsReturned);
    expect(rect.rowsRead).toBeLessThan(band.rowsRead / 5);
  });
});

describe("plan parsing", () => {
  it("counts rows read where rows leave the table, and pages from the root", () => {
    const r = readPlan(
      {
        "Node Type": "Bitmap Heap Scan", "Relation Name": "orders", "Actual Rows": 20, "Actual Loops": 1, "Rows Removed by Index Recheck": 3, "Shared Hit Blocks": 20, "Shared Read Blocks": 2,
        Plans: [{ "Node Type": "Bitmap Index Scan", "Index Name": "orders_customer_id", "Actual Rows": 23, "Actual Loops": 1, "Shared Hit Blocks": 2 }],
      },
      0.1,
    );
    expect(r).toMatchObject({ nodes: ["Bitmap Heap Scan", "Bitmap Index Scan"], rowsReturned: 20, rowsRead: 23, pages: 22, indexesUsed: ["orders_customer_id"] });
    expect(r.plan.children[0]).toMatchObject({ node: "Bitmap Index Scan", on: "orders_customer_id", rows: 23 });
  });

  it("accepts only an index on the lab's table", () => {
    expect(parseIndex("CREATE INDEX a ON orders (customer_id)")).toEqual({ name: "a", table: "orders" });
    expect(parseIndex("create unique index b on kitties using hash (key);")).toEqual({ name: "b", table: "kitties" });
    expect(parseIndex("DROP TABLE orders")).toBeNull();
    expect(parseIndex("CREATE INDEX a ON orders (x); DROP TABLE orders")).toBeNull();
  });

  it("refuses anything but one SELECT", async () => {
    await expect(explain(db, "DELETE FROM orders")).rejects.toThrow(RangeError);
    await expect(explain(db, "SELECT 1; DROP TABLE orders")).rejects.toThrow(RangeError);
  });
});
