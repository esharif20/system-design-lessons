// Postgres lab: a seeded table, a query, and the learner's choice of indexes, read back through
// EXPLAIN (ANALYZE, BUFFERS). What it reports are counts (rows read, 8 kB pages touched) and the plan
// Postgres chose; the times are WASM in memory and only shown as such. Takes the database as a
// parameter so the Worker and the tests share it.
import type { PGlite } from "@electric-sql/pglite";

// Every table is built from generate_series with no random(), so each machine gets the same rows.
// Primes (7919, 104729) spread values across the table so neighbours on disk are not neighbours in
// the index.
export type LabTable = { id: string; label: string; columns: string; maxRows: number; build: (rows: number) => string };

export const TABLES: Record<string, LabTable> = {
  orders: {
    id: "orders",
    label: "orders: one row per order, 10,000 customers",
    columns: "id, customer_id, created_at, total_pence, note",
    maxRows: 1_000_000,
    build: (rows) => `
      CREATE TABLE orders (id int PRIMARY KEY, customer_id int NOT NULL, created_at date NOT NULL, total_pence int NOT NULL, note text NOT NULL);
      INSERT INTO orders SELECT i, (i::bigint * 7919) % 10000, date '2025-01-01' + (i % 365), 100 + i % 9900, md5(i::text)
        FROM generate_series(1, ${rows}) AS i;`,
  },
  // Keys as in the book's range example, kitty00000 to kitty99999, inserted out of order.
  kitties: {
    id: "kitties",
    label: "kitties: one row per key, kitty00000 upwards",
    columns: "key, plays",
    maxRows: 100_000,
    build: (rows) => `
      CREATE TABLE kitties (key text NOT NULL, plays int NOT NULL);
      INSERT INTO kitties SELECT 'kitty' || lpad(((i::bigint * 7919) % ${rows})::text, 5, '0'), i % 1000
        FROM generate_series(0, ${rows - 1}) AS i;`,
  },
  // Points spread evenly over a 0.4 by 0.6 degree box around London (our example, not real places).
  restaurants: {
    id: "restaurants",
    label: "restaurants: one row per place, latitude and longitude",
    columns: "id, name, lat, lng",
    maxRows: 1_000_000,
    build: (rows) => `
      CREATE TABLE restaurants (id int PRIMARY KEY, name text NOT NULL, lat float8 NOT NULL, lng float8 NOT NULL);
      INSERT INTO restaurants SELECT i, 'place ' || i, 51.3 + ((i::bigint * 7919) % 100003) / 100003.0 * 0.4, -0.5 + ((i::bigint * 104729) % 100019) / 100019.0 * 0.6
        FROM generate_series(1, ${rows}) AS i;`,
  },
};

// Only one connection and no parallel workers or JIT, so plans depend on the data alone. A statistics
// target this high makes ANALYZE read every row instead of a random sample.
const SESSION = "SET max_parallel_workers_per_gather = 0; SET jit = off; SET default_statistics_target = 10000;";

export async function setupTable(db: PGlite, table: string, rows: number) {
  const t = TABLES[table];
  if (!t) throw new RangeError(`no lab table called ${table}`);
  if (!Number.isInteger(rows) || rows < 1 || rows > t.maxRows) throw new RangeError(`rows must be a whole number from 1 to ${t.maxRows}`);
  await db.exec(`${SESSION} DROP TABLE IF EXISTS ${t.id} CASCADE; ${t.build(rows)}`);
  // PGlite runs no autovacuum, so statistics and the visibility map need this by hand.
  await db.exec(`VACUUM ANALYZE ${t.id}`);
}

// An index statement the lab accepts: CREATE [UNIQUE] INDEX name ON table ... Anything else is refused,
// so free play stays about indexes.
const INDEX_RE = /^\s*create\s+(unique\s+)?index\s+([a-z_][a-z0-9_]*)\s+on\s+([a-z_][a-z0-9_]*)\b[^;]*;?\s*$/i;
export function parseIndex(sql: string): { name: string; table: string } | null {
  const m = INDEX_RE.exec(sql);
  return m ? { name: m[2].toLowerCase(), table: m[3].toLowerCase() } : null;
}

// Drops every index on the table except its primary key, then builds the chosen ones.
export async function setIndexes(db: PGlite, table: string, ddl: string[]) {
  const bad = ddl.find((s) => parseIndex(s)?.table !== table);
  if (bad !== undefined) throw new RangeError(`not an index on ${table}: ${bad}`);
  const { rows } = await db.query<{ name: string }>(
    `SELECT indexrelid::regclass::text AS name FROM pg_index WHERE indrelid = $1::regclass AND NOT indisprimary`,
    [table],
  );
  for (const { name } of rows) await db.exec(`DROP INDEX ${name}`);
  for (const s of ddl) await db.exec(s);
  await db.exec(`ANALYZE ${table}`);
}

export type PlanNode = {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Actual Rows": number;
  "Actual Loops": number;
  "Rows Removed by Filter"?: number;
  "Rows Removed by Index Recheck"?: number;
  "Heap Fetches"?: number;
  "Shared Hit Blocks"?: number;
  "Shared Read Blocks"?: number;
  "Index Cond"?: string;
  "Recheck Cond"?: string;
  Filter?: string;
  Plans?: PlanNode[];
};

// One step of the plan as the lab shows it: what it did, to what, and the counts it reports.
export type PlanStep = {
  node: string;
  on?: string; // the table or index it reads
  cond?: string; // the condition it applies, as Postgres prints it
  rows: number; // rows it passed up, over all loops
  removed: number; // rows it looked at and threw away
  heapFetches?: number; // index-only scans: rows it still had to check in the table
  pages: number; // 8 kB pages touched by this step and the steps under it
  children: PlanStep[];
};

export type Explained = {
  plan: PlanStep;
  nodes: string[]; // root first
  rowsReturned: number;
  rowsRead: number; // rows the table and index-only scans looked at: kept plus thrown away
  pages: number; // 8 kB pages touched
  indexesUsed: string[];
  ms: number; // WASM, one user, in memory: shown as that, never graded
};

// Where rows come out of the table. A Bitmap Index Scan only marks pages; its Bitmap Heap Scan reads.
const READS_ROWS = new Set(["Seq Scan", "Index Scan", "Index Only Scan", "Bitmap Heap Scan"]);

const step = (n: PlanNode): PlanStep => ({
  node: n["Node Type"],
  on: n["Index Name"] ?? n["Relation Name"],
  cond: n["Index Cond"] ?? n["Recheck Cond"] ?? n.Filter,
  rows: n["Actual Rows"] * n["Actual Loops"],
  removed: ((n["Rows Removed by Filter"] ?? 0) + (n["Rows Removed by Index Recheck"] ?? 0)) * n["Actual Loops"],
  heapFetches: n["Heap Fetches"],
  pages: (n["Shared Hit Blocks"] ?? 0) + (n["Shared Read Blocks"] ?? 0),
  children: (n.Plans ?? []).map(step),
});

const walk = (s: PlanStep): PlanStep[] => [s, ...s.children.flatMap(walk)];

export function readPlan(root: PlanNode, ms: number): Explained {
  const plan = step(root);
  const all = walk(plan);
  return {
    plan,
    nodes: all.map((s) => s.node),
    rowsReturned: plan.rows,
    rowsRead: all.filter((s) => READS_ROWS.has(s.node)).reduce((n, s) => n + s.rows + s.removed, 0),
    pages: plan.pages,
    indexesUsed: [...new Set(all.filter((s) => s.node.includes("Index") && s.on).map((s) => s.on!))],
    ms,
  };
}

// Only a read: the lab never runs a learner's statement other than an index.
export async function explain(db: PGlite, query: string): Promise<Explained> {
  if (!/^\s*select\b/i.test(query) || query.includes(";")) throw new RangeError("the lab explains one SELECT");
  const res = await db.query<{ "QUERY PLAN": [{ Plan: PlanNode; "Execution Time": number }] }>(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query}`);
  const [{ Plan, "Execution Time": ms }] = res.rows[0]["QUERY PLAN"];
  return readPlan(Plan, ms);
}

// The spike's original case: 200,000 orders and one customer's 20, with and without an index.
export const ROWS = 200_000;
export const QUERY = "SELECT id, total_pence FROM orders WHERE customer_id = 42";
export const INDEX = "CREATE INDEX orders_customer_id ON orders (customer_id)";
