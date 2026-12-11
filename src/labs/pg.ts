// Postgres lab: one table, one query, EXPLAIN (ANALYZE, BUFFERS) with and without an index. Takes the
// database as a parameter so the Worker and the tests share it.
import type { PGlite } from "@electric-sql/pglite";

export const ROWS = 200_000;
export const QUERY = "SELECT id, total_pence FROM orders WHERE customer_id = 42";
export const INDEX = "CREATE INDEX orders_customer_id ON orders (customer_id)";

// No random(): the same rows on every machine. 7919 is prime, so each of the 10,000 customers gets 20
// orders spread across the table.
const SETUP = `
  SET max_parallel_workers_per_gather = 0;
  SET jit = off;
  DROP TABLE IF EXISTS orders;
  CREATE TABLE orders (id int PRIMARY KEY, customer_id int NOT NULL, total_pence int NOT NULL, note text NOT NULL);
  INSERT INTO orders SELECT i, (i::bigint * 7919) % 10000, 100 + i % 9900, md5(i::text)
    FROM generate_series(1, ${ROWS}) AS i;
`;

export type PlanNode = {
  "Node Type": string;
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter"?: number;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  Plans?: PlanNode[];
};

export type Explained = {
  nodes: string[]; // root first
  rowsReturned: number;
  rowsRead: number; // rows the table scan looked at: kept plus thrown away
  buffers: number; // 8 kB pages touched
  ms: number; // WASM, one user, in memory: only the ratio between two runs means anything
};

const walk = (n: PlanNode): PlanNode[] => [n, ...(n.Plans ?? []).flatMap(walk)];

export function readPlan(plan: PlanNode, ms: number): Explained {
  const all = walk(plan);
  // The leaf is where rows come off disk: the Seq Scan, Index Scan or Bitmap Index Scan.
  const scan = all.findLast((n) => n["Node Type"] !== "Bitmap Index Scan") ?? plan;
  return {
    nodes: all.map((n) => n["Node Type"]),
    rowsReturned: plan["Actual Rows"] * plan["Actual Loops"],
    rowsRead: (scan["Actual Rows"] + (scan["Rows Removed by Filter"] ?? 0)) * scan["Actual Loops"],
    buffers: (plan["Shared Hit Blocks"] ?? 0) + (plan["Shared Read Blocks"] ?? 0),
    ms,
  };
}

export async function explain(db: PGlite): Promise<Explained> {
  const res = await db.query<{ "QUERY PLAN": [{ Plan: PlanNode; "Execution Time": number }] }>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${QUERY}`,
  );
  const [{ Plan, "Execution Time": ms }] = res.rows[0]["QUERY PLAN"];
  return readPlan(Plan, ms);
}

export type Side = { runs: Explained[]; identical: boolean; rows: string };
export type PgResult = { without: Side; with: Side; setupMs: number; indexMs: number };

async function side(db: PGlite): Promise<Side> {
  const runs: Explained[] = [];
  const seen = new Set<string>();
  let rows = "";
  for (let i = 0; i < 3; i++) {
    runs.push(await explain(db));
    rows = JSON.stringify((await db.query(QUERY)).rows);
    const { ms: _, ...stable } = runs[i];
    seen.add(JSON.stringify(stable) + rows);
  }
  return { runs, identical: seen.size === 1, rows };
}

export async function probe(db: PGlite): Promise<PgResult> {
  let t = performance.now();
  await db.exec(SETUP);
  // PGlite runs no autovacuum, so statistics and the visibility map need this by hand.
  await db.exec("VACUUM ANALYZE orders");
  const setupMs = performance.now() - t;
  const without = await side(db);
  t = performance.now();
  await db.exec(INDEX);
  await db.exec("ANALYZE orders");
  const indexMs = performance.now() - t;
  return { without, with: await side(db), setupMs, indexMs };
}
