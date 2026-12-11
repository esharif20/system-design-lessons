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
  // A sales fact table: 50 stores, 10,000 sales a day for 20 days from 1 March 2025, in date order.
  sales: {
    id: "sales",
    label: "sales: one row per sale, 50 stores, 20 days",
    columns: "id, sale_date, store_id, product_id, amount_pence",
    maxRows: 1_000_000,
    build: (rows) => `
      CREATE TABLE sales (id int PRIMARY KEY, sale_date date NOT NULL, store_id int NOT NULL, product_id int NOT NULL, amount_pence int NOT NULL);
      INSERT INTO sales SELECT i, date '2025-03-01' + (i - 1) / ${Math.max(1, Math.round(rows / 20))}, (i::bigint * 7919) % 50, (i::bigint * 104729) % 5000, 50 + (i * 37) % 4950
        FROM generate_series(1, ${rows}) AS i;`,
  },
  // Accounts looked up by a long handle: 200 characters, so few fit on an 8 kB page.
  accounts: {
    id: "accounts",
    label: "accounts: one row per account, 200-character handles",
    columns: "id, handle, joined",
    maxRows: 200_000,
    build: (rows) => `
      CREATE TABLE accounts (id int PRIMARY KEY, handle text NOT NULL, joined date NOT NULL);
      INSERT INTO accounts SELECT i, 'user-' || lpad(((i::bigint * 7919) % ${rows})::text, 195, '0'), date '2020-01-01' + i % 1500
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

// A statement the lab accepts: CREATE [UNIQUE] INDEX name ON table ..., or CREATE MATERIALIZED VIEW name
// AS SELECT ... FROM table ... (a stored copy of a query's answer). Anything else is refused, so the lab
// stays about where data is kept.
const INDEX_RE = /^\s*create\s+(unique\s+)?index\s+([a-z_][a-z0-9_]*)\s+on\s+([a-z_][a-z0-9_]*)\b[^;]*;?\s*$/i;
const VIEW_RE = /^\s*create\s+materialized\s+view\s+([a-z_][a-z0-9_]*)\s+as\s+select\b[^;]*?\bfrom\s+([a-z_][a-z0-9_]*)\b[^;]*;?\s*$/i;
export function parseIndex(sql: string): { name: string; table: string; view?: true } | null {
  const m = INDEX_RE.exec(sql);
  if (m) return { name: m[2].toLowerCase(), table: m[3].toLowerCase() };
  const v = VIEW_RE.exec(sql);
  return v ? { name: v[1].toLowerCase(), table: v[2].toLowerCase(), view: true } : null;
}

// Drops every materialised view and every index on the table except its primary key, then builds the
// chosen ones. The lab's database only ever holds one table.
export async function setIndexes(db: PGlite, table: string, ddl: string[]) {
  const bad = ddl.find((s) => parseIndex(s)?.table !== table);
  if (bad !== undefined) throw new RangeError(`not an index on ${table}: ${bad}`);
  const views = await db.query<{ name: string }>("SELECT matviewname AS name FROM pg_matviews WHERE schemaname = 'public'");
  for (const { name } of views.rows) await db.exec(`DROP MATERIALIZED VIEW ${name}`);
  const { rows } = await db.query<{ name: string }>(
    `SELECT indexrelid::regclass::text AS name FROM pg_index WHERE indrelid = $1::regclass AND NOT indisprimary`,
    [table],
  );
  for (const { name } of rows) await db.exec(`DROP INDEX ${name}`);
  for (const s of ddl) {
    await db.exec(s);
    const p = parseIndex(s)!;
    if (p.view) await db.exec(`VACUUM ANALYZE ${p.name}`);
  }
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
