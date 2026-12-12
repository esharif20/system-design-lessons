// GH-118: the simulator's numbers against real software, on this machine, one engine at a time.
//
//   node scripts/calibrate/run.mjs --dry [engine ...]   A few seconds each at a tiny load; Redis if none is named. Writes nothing to docs/.
//   node scripts/calibrate/run.mjs --full               Every engine, then docs/accuracy.json and docs/accuracy.md.
//   node scripts/calibrate/run.mjs --full <engine ...>  Those engines measured for real, but written to a temporary folder.
//
// The full run takes about 45 minutes, up to 2.5 GB of Docker's memory and about 6 GB of disk for the
// images. It needs an idle machine, and refuses to start on a busy one: anything else using the
// processor shows up in the results.
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { cpus, loadavg, tmpdir, totalmem } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { whyNotNow } from "./stats.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "../..");
const [mode, ...asked] = process.argv.slice(2);
const dry = mode !== "--full";
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 26, ...opts });

const KEYS = dry ? 1000 : 100_000;
const LIGHT = dry ? { rate: 50, seconds: 3, warmS: 1 } : { rate: 200, seconds: 30, warmS: 10 };
const CONNS = 4; // twice the engine's two cores, the rule the Postgres profile cites
const KNEE = { seconds: 15, warmS: 5, load: [0.1, 0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2] };

const dir = mkdtempSync(path.join(tmpdir(), "sdm-calibrate-"));
const env = { ...process.env, CALIBRATE_BUILD: dir };
const compose = (...args) => sh("docker", ["compose", "-f", path.join(here, "compose.yml"), ...args], { env });
const load = (phase) => {
  const out = JSON.parse(compose("--profile", "load", "run", "--rm", "--no-deps", "-T", "load", JSON.stringify({ keys: KEYS, conns: CONNS, ...phase })).trim().split("\n").at(-1));
  if (out.errors) throw new Error(`${phase.engine} ${phase.op}: ${out.errors} requests failed, first: ${out.firstError}`);
  return out;
};
const inBox = (service, ...args) => compose("exec", "-T", service, ...args);

// --- Three clocks, each in ms for one operation ---

// 1. Processor time: what a run used, shared over its requests. The run is busy enough that idle
//    waiting is a small part of it. For software that works on one request at a time per core, this
//    is how long a request holds its worker.
const perRequest = (usedMs, rate) => (engine, op) => {
  const idle = -usedMs() + usedMs(); // what asking costs by itself
  const before = usedMs();
  const r = load({ engine, op, conns: 50, ...(dry ? { rate: Math.min(rate, 1000), seconds: 3 } : { rate, seconds: 15 }) });
  if (r.unfinished) throw new Error(`${engine} ${op}: ${r.unfinished} requests never finished`);
  return (usedMs() - before - idle) / r.sent;
};
const boxCpuMs = (service) => () => Number(/usage_usec (\d+)/.exec(inBox(service, "cat", "/sys/fs/cgroup/cpu.stat"))[1]) / 1000;
// Redis runs commands on its main thread; the others only help with housekeeping.
const redisCpuMs = () => {
  const info = inBox("redis", "redis-cli", "info", "cpu");
  return ["sys", "user"].reduce((ms, k) => ms + Number(new RegExp(`used_cpu_${k}_main_thread:([\\d.]+)`).exec(info)[1]) * 1000, 0);
};
// 2. The engine's own statistics: see each engine's `inside`.
// 3. From the client: for figures the catalogue itself takes from there.
const trip = (engine, op, light) => light.held.mean;
const lessEmptyTrip = (engine, op, light, noop) => light.held.mean - noop.held.mean;

const psql = (sql, box = "postgres") => inBox(box, "psql", "-U", "postgres", "-qAt", "-c", sql).trim();
const pgTables = (box) => {
  psql("create table kv (id int primary key, v text not null)", box);
  psql(`insert into kv select i, repeat('x', 100) from generate_series(1, ${KEYS}) i`, box);
  psql("vacuum analyze kv", box);
};
const cql = (text) => inBox("cassandra", "cqlsh", "-e", text);
const mysql = (sql) => inBox("mysql", "mysql", "-uroot", "-N", "-B", "sdm", "-e", sql).trim();
const search = (method, at, body) => JSON.parse(inBox("opensearch", "curl", "-sf", "-X", method, "-H", "Content-Type: application/json", ...(body ? ["-d", body] : []), `http://127.0.0.1:9200/${at}`));
const searchStats = (op) => {
  const s = search("GET", `${op === "read" ? "kv" : "entries"}/_stats/search,indexing`)._all.total;
  return op === "read" ? { n: s.search.query_total, ms: s.search.query_time_in_millis + s.search.fetch_time_in_millis } : { n: s.indexing.index_total, ms: s.indexing.index_time_in_millis };
};
// A JVM, and Node, are slow until their hot paths are compiled: run everything before anything counts.
const warmUp = (engine, ops, rate) => { for (const op of ops) load({ engine, op, ...(dry ? { rate: 100, seconds: 3 } : { rate, seconds: 20 }) }); };

let searched; // OpenSearch only ever adds to its counters
const BOTH = ["read", "write"];

// Each engine: what to start, how to set it up, the operations it has, and how long one takes inside it.
const ENGINES = {
  redis: { setup: () => load({ engine: "redis", op: "fill" }), inside: perRequest(redisCpuMs, 20_000) },
  memcached: { setup: () => load({ engine: "memcached", op: "fill" }), inside: perRequest(boxCpuMs("memcached"), 20_000) },
  // Counted as the catalogue counts it: one round trip from the limiter to Redis, script included.
  redis_token_bucket: { service: "redis", ops: ["write"], inside: trip },
  postgres: {
    setup: () => {
      psql("create extension if not exists pg_stat_statements");
      pgTables("postgres");
      psql("create table entries (id bigserial primary key, v text not null)");
    },
    reset: () => psql("select pg_stat_statements_reset(), pg_stat_reset_shared('wal')"),
    // An insert's statement time stops before its commit, so the log's write and flush are added.
    inside: (engine, op) => Number(psql(`select mean_exec_time + ${op === "read" ? 0 : "(select wal_write_time + wal_sync_time from pg_stat_wal) / calls"} from pg_stat_statements where query like '${op === "read" ? "select v from kv" : "insert into entries"}%' order by calls desc limit 1`)),
    knee: true,
  },
  mysql: {
    setup: () => {
      mysql(`create table kv (id int primary key, v text not null); create table entries (id bigint auto_increment primary key, v text not null); set cte_max_recursion_depth = ${KEYS}; insert into kv with recursive n (i) as (select 1 union all select i + 1 from n where i < ${KEYS}) select i, repeat('x', 100) from n; analyze table kv`);
    },
    reset: () => mysql("truncate table performance_schema.events_statements_summary_by_digest"),
    // Autocommit, so the statement's time includes its commit. The table keeps picoseconds.
    inside: (engine, op) => Number(mysql(`select sum(sum_timer_wait) / sum(count_star) / 1e9 from performance_schema.events_statements_summary_by_digest where digest_text like '${op === "read" ? "SELECT `v` FROM `kv`" : "INSERT INTO `entries`"}%'`)),
  },
  cassandra: {
    setup: () => {
      cql("create keyspace sdm with replication = {'class': 'SimpleStrategy', 'replication_factor': 1}; create table sdm.kv (id int primary key, v text); create table sdm.entries (id int primary key, v text);");
      load({ engine: "cassandra", op: "fill" });
      warmUp("cassandra", BOTH, 2000);
    },
    // A median, not a mean: its own tables keep percentiles only.
    inside: (engine, op) => Number(cql(`select p50th_ms from system_views.coordinator_${op}_latency where keyspace_name = 'sdm' and table_name = '${op === "read" ? "kv" : "entries"}'`).split("\n").map((l) => l.trim()).find((l) => /^[\d.]+$/.test(l))),
  },
  kafka: {
    ops: ["write"],
    setup: () => {
      inBox("kafka", "/opt/kafka/bin/kafka-topics.sh", "--bootstrap-server", "127.0.0.1:9092", "--create", "--topic", "entries", "--partitions", "1", "--replication-factor", "1");
      warmUp("kafka", ["write"], 2000);
    },
    inside: lessEmptyTrip,
  },
  opensearch: {
    setup: () => {
      for (const index of ["kv", "entries"]) search("PUT", index, '{"settings":{"number_of_shards":1,"number_of_replicas":0},"mappings":{"properties":{"v":{"type":"text"}}}}');
      load({ engine: "opensearch", op: "fill" });
      search("POST", "kv/_forcemerge?max_num_segments=1");
      search("POST", "kv/_refresh");
      warmUp("opensearch", BOTH, 500);
    },
    reset: (op) => { searched = searchStats(op); },
    inside: (engine, op) => { const now = searchStats(op); return (now.ms - searched.ms) / (now.n - searched.n); },
  },
  nginx: { ops: ["read"], inside: perRequest(boxCpuMs("nginx"), 10_000) },
  kong: { ops: ["read"], setup: () => warmUp("kong", ["read"], 2000), inside: perRequest(boxCpuMs("kong"), 3000) },
  node: {
    first: "appdb",
    build: () => {
      cpSync(path.join(here, "apps/node"), path.join(dir, "node"), { recursive: true });
      sh("npm", ["ci", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: path.join(dir, "node") });
    },
    setup: () => warmUp("node", BOTH, 1000),
    inside: perRequest(boxCpuMs("node"), 1500),
  },
  go: {
    first: "appdb",
    build: () => {
      mkdirSync(path.join(dir, "go"));
      const GOARCH = { arm64: "arm64", x64: "amd64" }[process.arch];
      sh("go", ["build", "-trimpath", "-o", path.join(dir, "go/server"), "."], { cwd: path.join(here, "apps/go"), env: { ...process.env, CGO_ENABLED: "0", GOOS: "linux", GOARCH } });
    },
    setup: () => warmUp("go", BOTH, 1000),
    inside: perRequest(boxCpuMs("go"), 3000),
  },
};

const unknown = asked.filter((e) => !ENGINES[e]);
if ((mode !== "--dry" && mode !== "--full") || unknown.length) {
  console.error(`${unknown.length ? `No engine called ${unknown.join(", ")}. ` : ""}Usage: node scripts/calibrate/run.mjs --dry | --full [${Object.keys(ENGINES).join(" | ")}]`);
  process.exit(2);
}
const engines = asked.length ? asked : dry ? ["redis"] : Object.keys(ENGINES);
if (!dry) {
  const why = whyNotNow(sh("docker", ["ps", "--format", "{{.Names}}"]).trim().split("\n").filter(Boolean), loadavg()[0]);
  if (why) {
    console.error(`Not starting: ${why}.`);
    process.exit(3);
  }
}

function measure(engine) {
  const e = ENGINES[engine];
  console.error(`\n${engine}: starting`);
  try {
    e.build?.();
    if (e.first) {
      compose("up", "-d", "--wait", e.first);
      pgTables(e.first);
    }
    compose("up", "-d", "--wait", e.service ?? engine);
    e.setup?.();
    const noop = load({ engine, op: "noop", ...LIGHT });
    console.error(`  empty round trip: p50 ${noop.latency.p50} ms`);
    const ops = (e.ops ?? BOTH).map((op) => {
      e.reset?.(op);
      const r = load({ engine, op, ...LIGHT });
      const insideMs = e.inside(engine, op, r, noop);
      if (!(insideMs > 0)) throw new Error(`${engine} gave no time for ${op}: ${insideMs}`);
      console.error(`  ${op}: p50 ${r.latency.p50} ms, p99 ${r.latency.p99} ms, one operation ${insideMs} ms`);
      return { op, insideMs, ...r };
    });
    return { engine, ops, noop, ...(e.knee && !dry ? { knee: knee(engine) } : {}) };
  } finally {
    compose("down", "-v");
  }
}

// Point reads at rising rates. The steps are shares of what the connections could carry if a busy
// server were as quick as an idle one, which is also what the simulator assumes.
function knee(engine) {
  const base = load({ engine, op: "read", ...LIGHT, rate: 500 });
  const capacity = (CONNS / base.held.mean) * 1000;
  const steps = KNEE.load.map((share) => {
    const s = load({ engine, op: "read", rate: Math.round((share * capacity) / 100) * 100 || 100, seconds: KNEE.seconds, warmS: KNEE.warmS });
    console.error(`  ${s.rate}/s: p50 ${s.latency.p50} ms, p99 ${s.latency.p99} ms, generator late by ${s.late.p99} ms`);
    return s;
  });
  return { serviceMs: base.held.mean, conns: CONNS, steps };
}

const file = path.join(dir, "raw.json");
const services = JSON.parse(compose("--profile", "*", "config", "--format", "json")).services;
const raw = {
  dry,
  measuredOn: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  machine: `${cpus()[0].model}, ${Math.round(totalmem() / 2 ** 30)} GB of memory`,
  docker: sh("docker", ["version", "--format", "{{.Server.Version}}"]).trim(),
  images: Object.fromEntries(Object.entries(services).map(([k, v]) => [k, v.image])),
  engines: [],
  failed: [],
};
// One engine that will not run costs only its own rows, and what is measured is saved as it comes.
for (const engine of engines) {
  try {
    raw.engines.push(measure(engine));
  } catch (err) {
    raw.failed.push({ engine, why: String(err.message ?? err).split("\n")[0] });
    console.error(`  FAILED: ${err.message ?? err}`);
  }
  writeFileSync(file, JSON.stringify(raw, null, 2));
}
console.error(`\nRaw results: ${file}`);
const out = dry || asked.length ? dir : path.join(root, "docs");
const reported = raw.engines.length ? spawnSync(path.join(root, "node_modules/.bin/tsx"), [path.join(here, "report.ts"), file, out], { cwd: root, stdio: "inherit" }).status : 1;
process.exit(reported || (raw.failed.length ? 1 : 0));
