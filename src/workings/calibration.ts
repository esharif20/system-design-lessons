// The comparison behind docs/accuracy.*: scripts/calibrate/run.mjs times real engines, and this puts
// the simulator's numbers beside them.
import { DesignGraph, TestCase, type ComponentType } from "@/src/contracts";
import { getProfile, type Range } from "@/src/sim/catalogue";
import { simulate } from "@/src/sim/des";
import { num, range } from "./facts";
import type { Measured } from "./measured";

type Summary = { n: number; mean: number; p50: number; p99: number; cv: number };
// One phase of load: `latency` from the moment each request was due, `held` from when it got a
// connection, `late` how far the generator ran behind its own schedule.
export type Phase = { rate: number; seconds: number; warmS: number; conns: number; latency: Summary; held: Summary; late: Summary; unfinished: number };
export type Raw = {
  dry: boolean;
  measuredOn: string;
  machine: string;
  docker: string;
  images: Record<string, string>;
  engines: {
    engine: keyof typeof ENGINE;
    ops: (Phase & { op: "read" | "write"; insideMs: number })[];
    noop: Phase;
    knee?: { serviceMs: number; conns: number; steps: Phase[] };
    appends?: { conns: number; perRequest: number; perSecond: number }[]; // messages one partition took
  }[];
  note?: string; // anything a reader should know about how this set of results came about
  failed?: { engine: string; why: string }[]; // engines that would not run: their rows are missing
};

// Where each time comes from. They are not the same thing, so every row names its own.
const CLOCK = {
  cpu: "processor time",
  mean: "the engine's mean",
  client: "seen by the client",
} as const;
type Engine = { type: ComponentType; name: string; read?: string; write?: string; clock: keyof typeof CLOCK; how: string };
const ENGINE = {
  redis: { type: "cache", name: "Redis", read: "GET", write: "SET", clock: "cpu", how: "the main thread's processor time, shared over the requests" },
  memcached: { type: "cache", name: "Memcached", read: "get", write: "set", clock: "cpu", how: "its processor time, shared over the requests" },
  redis_token_bucket: { type: "rate_limiter", name: "Redis token bucket", write: "one check", clock: "client", how: "a whole round trip, because that is what the catalogue counts" },
  postgres: { type: "database", name: "Postgres", read: "read by primary key", write: "single-row insert", clock: "mean", how: "`pg_stat_statements`, plus the log's write and flush for an insert. It leaves out reading the request and sending the reply" },
  mysql: { type: "database", name: "MySQL", read: "read by primary key", write: "single-row insert", clock: "mean", how: "its statement summary, which includes the commit" },
  cassandra: { type: "database", name: "Cassandra", read: "single-partition read", write: "single-partition write", clock: "mean", how: "its running totals for client requests. They leave out reading the request and sending the reply" },
  kafka: { type: "queue", name: "Kafka", write: "one message stored", clock: "client", how: "the whole round trip of a produce request, because the catalogue cites what a producer waits. There is one broker, so it never waits for a copy on another, which a real cluster does" },
  opensearch: { type: "search_index", name: "OpenSearch", read: "one-word search", write: "one document indexed", clock: "mean", how: "its search and indexing statistics. They leave out parsing the request and flushing the log" },
  nginx: { type: "load_balancer", name: "NGINX", read: "one request passed on", clock: "cpu", how: "its processor time, shared over the requests" },
  kong: { type: "api_gateway", name: "Kong", read: "one request passed on, with a key check and a rate limit", clock: "cpu", how: "its processor time, shared over the requests" },
  node: { type: "app_server", name: "Node", read: "one query, JSON out", write: "a read, an update, JSON out", clock: "cpu", how: "its processor time, shared over the requests. The service does nothing but the query, so a real one takes longer" },
  go: { type: "app_server", name: "Go", read: "one query, JSON out", write: "a read, an update, JSON out", clock: "cpu", how: "the same service and the same clock as Node" },
} as const satisfies Record<string, Engine>;
export const MEASURABLE: string[] = Object.entries(ENGINE).map(([id, e]) => `${e.type}/${id}`);
const opName = (engine: keyof typeof ENGINE, op: "read" | "write") => (ENGINE[engine] as Engine)[op] ?? op;

const profileRange = (engine: keyof typeof ENGINE, op: "read" | "write"): Range => getProfile(ENGINE[engine].type, engine)[op === "read" ? "readMs" : "writeMs"];

// A step counts only if the generator kept to its schedule and every request finished; otherwise the
// timing is of the generator, not of the engine.
export const usable = (s: Phase) => s.unfinished === 0 && s.late.p99 <= 0.2 * s.latency.p99;

// The simulator's answer for one box with this service time and this many workers, given the same
// arrivals, warm-up and length of run. The length matters: past saturation the line grows for as long
// as the load lasts.
export function predict(serviceMs: number, conns: number, step: Pick<Phase, "rate" | "seconds" | "warmS">): { p50Ms: number; p99Ms: number } {
  const graph = DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "db", type: "database", profile: "generic", params: { serviceMs, concurrency: conns } },
    ],
    edges: [{ id: "e", from: "client", to: "db", protocol: "inproc" }],
  });
  const durationS = step.warmS + step.seconds;
  const tc = TestCase.parse({ id: "knee", label: "knee", seed: 1, load: { rps: step.rate, durationS, warmupS: step.warmS, operations: [{ name: "read", share: 1, kind: "read" }] } });
  return simulate(graph, tc, { maxRequests: Math.ceil(step.rate * durationS * 2) }).ops.read;
}

const perSecond = (n: number) => n.toLocaleString("en-GB");

export function compare(raw: Raw): Measured {
  const rows: Measured["rows"] = [];
  for (const e of raw.engines) {
    const names = ENGINE[e.engine];
    for (const o of e.ops) {
      const r = profileRange(e.engine, o.op);
      rows.push({ part: "service", component: names.name, profile: `${names.type}/${e.engine}`, metric: `${opName(e.engine, o.op)} (${CLOCK[names.clock]})`, unit: "ms", simulated: r.typical, range: { low: r.low, high: r.high }, measured: o.insideMs });
    }
  }
  for (const e of raw.engines) {
    for (const s of e.knee?.steps.filter(usable) ?? []) {
      const p = predict(e.knee!.serviceMs, e.knee!.conns, s);
      const at = `point reads at ${perSecond(s.rate)} a second`;
      rows.push({ part: "queueing", component: ENGINE[e.engine].name, metric: `${at}, p50`, unit: "ms", simulated: p.p50Ms, measured: s.latency.p50 });
      rows.push({ part: "queueing", component: ENGINE[e.engine].name, metric: `${at}, p99`, unit: "ms", simulated: p.p99Ms, measured: s.latency.p99 });
    }
  }
  for (const e of raw.engines) {
    // The catalogue's own assumption is so many requests in flight, each carrying one message.
    const p = getProfile(ENGINE[e.engine].type, e.engine);
    for (const a of e.appends?.filter((x) => x.perRequest === 1 && x.conns === p.defaults.concurrency) ?? [])
      rows.push({ part: "rate", component: ENGINE[e.engine].name, metric: `messages one partition takes, ${a.conns} senders`, unit: "a second", simulated: (a.conns / p.writeMs.typical) * 1000, measured: a.perSecond });
  }
  return { measuredOn: raw.measuredOn, machine: raw.machine, rows };
}

const table = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
const times = (a: number, b: number) => (a >= b ? `${num(a / b)} times what was measured` : `${num(b / a)} times too low`);

export function markdown(raw: Raw, measured: Measured): string {
  const service = measured.rows.filter((r) => r.part === "service");
  const misses = service.filter((r) => r.measured < r.range!.low || r.measured > r.range!.high);
  const queueing = measured.rows.filter((r) => r.part === "queueing");
  const dropped = raw.engines.flatMap((e) => e.knee?.steps.filter((s) => !usable(s)) ?? []);
  // Short of full: where a design that works would run.
  const before = (knee?: { serviceMs: number; conns: number; steps: Phase[] }) => (knee?.steps ?? []).filter((s) => usable(s) && (s.rate * knee!.serviceMs) / 1000 / knee!.conns < 0.95)
    .map((s) => { const p = predict(knee!.serviceMs, knee!.conns, s); return { p50: p.p50Ms / s.latency.p50, p99: s.latency.p99 / p.p99Ms }; });
  const worst = queueing.length ? queueing.reduce((a, b) => (Math.abs(Math.log(b.simulated / b.measured)) > Math.abs(Math.log(a.simulated / a.measured)) ? b : a)) : null;
  // An engine's own clock can leave work out, and what the client waited leaves nothing out. A miss is
  // only beyond doubt if the client's wait misses the range too.
  const waited = (r: Measured["rows"][number]) => {
    const o = raw.engines.flatMap((e) => e.ops.map((x) => ({ x, metric: `${opName(e.engine, x.op)} (${CLOCK[ENGINE[e.engine].clock]})`, name: ENGINE[e.engine].name }))).find((x) => x.name === r.component && x.metric === r.metric)!;
    const p50 = o.x.latency.p50;
    return p50 < r.range!.low ? `The client waited ${num(p50)} ms in all (p50), also under the range.` : `The client waited ${num(p50)} ms in all (p50), which is not under the range, so this one is less certain.`;
  };
  const appends = raw.engines.find((e) => e.appends)?.appends;
  const rate = measured.rows.find((r) => r.part === "rate");
  const images = Object.entries(raw.images).map(([k, v]) => `${k} \`${v}\``).join(", ");
  const knee = raw.engines.find((e) => e.knee)?.knee;
  return `# The simulator against real software
${raw.dry ? "\n**A dry run: far too short to mean anything.**\n" : ""}
Measured on ${raw.measuredOn}, on ${raw.machine}, in Docker ${raw.docker}. Images: ${images}.
To repeat it: \`node scripts/calibrate/run.mjs --full\`.

## Method

- One engine ran at a time, on its own processor cores. The load came from a second container on the same network.
- The load is open loop. Every request has a time it is due, set in advance, and its latency counts from then, so a slow reply cannot hide the requests queued behind it.
- One operation's time comes from the clock nearest to what the catalogue counts. Where a clock leaves part of the work out, a figure a little below the range is not proof that the range is wrong:
${raw.engines.map((e) => `  - ${ENGINE[e.engine].name}: ${ENGINE[e.engine].how}.`).join("\n")}
- This is a laptop, in a virtual machine. Disk flushes in particular are not those of a cloud server.
- The data is small (100,000 short rows or documents) and always in memory, and each operation is the simplest of its kind. Real queries take longer.
${raw.note ? `- ${raw.note}\n` : ""}
## Service time at a light load

${table(["Operation", "Catalogue (low–high)", "Measured", "Inside the range?"], service.map((r) => [`${r.component}, ${r.metric}`, `${num(r.simulated)} ms (${range(r.range!)})`, `${num(r.measured)} ms`, misses.includes(r) ? "No" : "Yes"]))}

Seen from the client, network included. The empty round trip is the cheapest request the engine accepts, so it shows how much of each figure is not the operation.

${table(["Operation", "p50", "p99", "Empty round trip, p50"], raw.engines.flatMap((e) => e.ops.map((o) => [`${ENGINE[e.engine].name}, ${opName(e.engine, o.op)}`, `${num(o.latency.p50)} ms`, `${num(o.latency.p99)} ms`, `${num(e.noop.latency.p50)} ms`])))}

${misses.length ? `Outside the catalogue's range, for the Lead to decide on:\n\n${misses.map((r) => `- ${r.component}, ${r.metric}: measured ${num(r.measured)} ms, range ${range(r.range!)} ms. The typical value is ${times(r.simulated, r.measured)}. ${waited(r)}`).join("\n")}` : "Every service time fell inside the catalogue's range."}
${raw.failed?.length ? `\nNot measured, because it would not run: ${raw.failed.map((f) => `${f.engine} (${f.why})`).join("; ")}.\n` : ""}${appends ? `
## What one Kafka partition takes

Every sender waits for its reply before it sends again. ${rate ? `The simulator gives a partition ${perSecond(rate.simulated)} messages a second; with the same number in flight, this one took ${perSecond(rate.measured)}. ` : ""}The load generator is one program, so the partition may have had room for more. Against that, this is one broker that keeps no copies, and a cluster with three copies would take fewer from senders that wait.

${table(["Senders", "Messages a request", "Messages a second"], appends.map((a) => [String(a.conns), String(a.perRequest), perSecond(a.perSecond)]))}
` : ""}${knee ? `
## One box under a rising load

Postgres point reads over ${knee.conns} connections. The simulator was given the time a read held its connection at a light load, ${num(knee.serviceMs)} ms, and ${knee.conns} workers, so this tests the queueing and not the catalogue.

${table(["Requests a second", "p50 simulated", "p50 measured", "p99 simulated", "p99 measured"], knee.steps.filter(usable).map((s) => {
    const p = predict(knee.serviceMs, knee.conns, s);
    return [perSecond(s.rate), ...[p.p50Ms, s.latency.p50, p.p99Ms, s.latency.p99].map((v) => `${num(v)} ms`)];
  }))}
${before(knee).length ? `\nShort of full, the simulated p50 was ${num(Math.min(...before(knee).map((b) => b.p50)))} to ${num(Math.max(...before(knee).map((b) => b.p50)))} times the measured one, but the real p99 was ${num(Math.min(...before(knee).map((b) => b.p99)))} to ${num(Math.max(...before(knee).map((b) => b.p99)))} times the simulated one.${Math.min(...before(knee).map((b) => b.p99)) > 1.5 ? " The simulator is too hopeful about the slowest request in a hundred." : ""}\n` : ""}${worst ? `\nFurthest off: ${worst.component} ${worst.metric}, where the simulator says ${num(worst.simulated)} ms and the real one took ${num(worst.measured)} ms.\n` : ""}${dropped.length ? `\nLeft out, because the load generator fell behind or requests were still unfinished a minute after the load stopped: ${dropped.map((s) => `${perSecond(s.rate)} a second`).join(", ")}.\n` : ""}` : ""}`;
}
