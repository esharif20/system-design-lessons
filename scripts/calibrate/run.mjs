// GH-118: the simulator's numbers against real software, on this machine.
//
//   node scripts/calibrate/run.mjs --dry    Redis only, a few seconds at a tiny load. Writes nothing to docs/.
//   node scripts/calibrate/run.mjs --full   Every engine, then docs/accuracy.json and docs/accuracy.md.
//
// The full run takes about ten minutes and up to 2.5 GB of Docker's memory. Run it on an idle machine:
// anything else using the processor shows up in the results.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { cpus, tmpdir, totalmem } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "../..");
const mode = process.argv[2];
if (mode !== "--dry" && mode !== "--full") {
  console.error("Usage: node scripts/calibrate/run.mjs --dry | --full");
  process.exit(2);
}
const dry = mode === "--dry";

const KEYS = dry ? 1000 : 100_000;
const LIGHT = dry ? { rate: 50, seconds: 3, warmS: 1 } : { rate: 200, seconds: 30, warmS: 10 };
// 50 connections, as in redis-benchmark, which the Redis profile cites.
const BUSY = { conns: 50, ...(dry ? { rate: 2000, seconds: 3 } : { rate: 20_000, seconds: 15 }) };
const CONNS = 4; // twice the engine's two cores, the rule the Postgres profile cites
const KNEE = { seconds: 15, warmS: 5, load: [0.1, 0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2] };

const compose = (...args) => execFileSync("docker", ["compose", "-f", path.join(here, "compose.yml"), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 26 });
const load = (phase) => {
  const out = JSON.parse(compose("--profile", "load", "run", "--rm", "--no-deps", "-T", "load", JSON.stringify({ keys: KEYS, conns: CONNS, ...phase })).trim().split("\n").at(-1));
  if (out.errors) throw new Error(`${phase.engine} ${phase.op}: ${out.errors} requests failed, first: ${out.firstError}`);
  return out;
};
const redisCpuMs = () => {
  const info = compose("exec", "-T", "redis", "redis-cli", "info", "cpu");
  return ["sys", "user"].reduce((ms, k) => ms + Number(new RegExp(`used_cpu_${k}_main_thread:([\\d.]+)`).exec(info)[1]) * 1000, 0);
};
const psql = (sql) => compose("exec", "-T", "postgres", "psql", "-U", "postgres", "-qAt", "-c", sql).trim();
const cql = (text) => compose("exec", "-T", "cassandra", "cqlsh", "-e", text);

// Each engine: how to set it up, and how to read the time its own clock gives one operation, in ms.
const ENGINES = {
  redis: {
    setup: () => load({ engine: "redis", op: "fill" }),
    reset: () => {},
    // Redis's own clock (commandstats) times the command alone, not reading the request or writing the
    // reply, which are most of the work. So: the main thread's processor time, shared over the requests
    // of a run busy enough that idle waiting is a small part of it.
    inside: (op) => {
      const before = redisCpuMs();
      const r = load({ engine: "redis", op, ...BUSY });
      return (redisCpuMs() - before) / r.sent;
    },
  },
  postgres: {
    setup: () => {
      psql("create extension if not exists pg_stat_statements");
      psql("create table kv (id int primary key, v text not null)");
      psql(`insert into kv select i, repeat('x', 100) from generate_series(1, ${KEYS}) i`);
      psql("create table entries (id bigserial primary key, v text not null)");
      psql("vacuum analyze kv");
    },
    reset: () => psql("select pg_stat_statements_reset()"),
    inside: (op) => Number(psql(`select mean_exec_time from pg_stat_statements where query like '${op === "read" ? "select v from kv" : "insert into entries"}%' order by calls desc limit 1`)),
  },
  cassandra: {
    setup: () => {
      cql("create keyspace sdm with replication = {'class': 'SimpleStrategy', 'replication_factor': 1}; create table sdm.kv (id int primary key, v text); create table sdm.entries (id int primary key, v text);");
      load({ engine: "cassandra", op: "fill" });
      // A JVM is slow until its hot paths are compiled: run both operations before anything counts.
      for (const op of ["read", "write"]) load({ engine: "cassandra", op, rate: 2000, seconds: 20 });
    },
    reset: () => {},
    // A median, not a mean: its own tables keep percentiles only.
    inside: (op) => Number(cql(`select p50th_ms from system_views.coordinator_${op}_latency where keyspace_name = 'sdm' and table_name = '${op === "read" ? "kv" : "entries"}'`).split("\n").map((l) => l.trim()).find((l) => /^[\d.]+$/.test(l))),
  },
};

function measure(engine) {
  const e = ENGINES[engine];
  console.error(`\n${engine}: starting`);
  try {
    compose("up", "-d", "--wait", engine);
    e.setup();
    const ops = ["read", "write"].map((op) => {
      e.reset();
      const r = load({ engine, op, ...LIGHT });
      const insideMs = e.inside(op);
      if (!(insideMs > 0)) throw new Error(`${engine} gave no time of its own for ${op}`);
      console.error(`  ${op}: p50 ${r.latency.p50} ms, p99 ${r.latency.p99} ms, inside the server ${insideMs} ms`);
      return { op, insideMs, ...r };
    });
    const noop = load({ engine, op: "noop", ...LIGHT });
    console.error(`  empty round trip: p50 ${noop.latency.p50} ms`);
    return { engine, ops, noop, ...(engine === "postgres" && !dry ? { knee: knee(engine) } : {}) };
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

const raw = {
  dry,
  measuredOn: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
  machine: `${cpus()[0].model}, ${Math.round(totalmem() / 2 ** 30)} GB of memory`,
  docker: execFileSync("docker", ["version", "--format", "{{.Server.Version}}"], { encoding: "utf8" }).trim(),
  images: JSON.parse(compose("--profile", "*", "config", "--format", "json")).services,
  engines: (dry ? ["redis"] : ["redis", "postgres", "cassandra"]).map(measure),
};
raw.images = Object.fromEntries(Object.entries(raw.images).map(([k, v]) => [k, v.image]));

const dir = mkdtempSync(path.join(tmpdir(), "sdm-calibrate-"));
const file = path.join(dir, "raw.json");
writeFileSync(file, JSON.stringify(raw, null, 2));
console.error(`\nRaw results: ${file}`);
process.exit(spawnSync(path.join(root, "node_modules/.bin/tsx"), [path.join(here, "report.ts"), file, dry ? dir : path.join(root, "docs")], { cwd: root, stdio: "inherit" }).status ?? 1);
