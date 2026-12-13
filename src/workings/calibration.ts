// The comparison behind docs/accuracy.*: scripts/calibrate/run.mjs times real engines, and this puts
// the simulator's numbers beside them.
import { DesignGraph, TestCase, type ComponentType } from "@/src/contracts";
import { getProfile, type Range } from "@/src/sim/catalogue";
import { simulate } from "@/src/sim/des";
import { num, parseSource, range } from "./facts";
import type { Measured } from "./measured";

type Summary = { n: number; mean: number; p50: number; p99: number; cv: number };
// One phase of load: `latency` from the moment each request was due, `held` from when it got a
// connection, `late` how far the generator ran behind its own schedule, `without` the latency worked
// out again with the generator's own pauses taken out (scripts/calibrate/stats.mjs).
export type Phase = { rate: number; seconds: number; warmS: number; conns: number; latency: Summary; held: Summary; late: Summary; unfinished: number; without?: Summary };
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
    knee?: { serviceMs: number; conns: number; steps: (Phase & { empty?: Phase })[] };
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
type Engine = { type: ComponentType; name: string; read?: string; write?: string; clock: keyof typeof CLOCK; how: string; absent: string };
const ENGINE = {
  redis: { type: "cache", name: "Redis", read: "GET", write: "SET", clock: "cpu", how: "the main thread's processor time, shared over the requests", absent: "larger values and slower commands beside these" },
  memcached: { type: "cache", name: "Memcached", read: "get", write: "set", clock: "cpu", how: "its processor time, shared over the requests", absent: "larger values" },
  redis_token_bucket: { type: "rate_limiter", name: "Redis token bucket", write: "one check", clock: "client", how: "a whole round trip, because that is what the catalogue counts", absent: "the network between two machines" },
  postgres: { type: "database", name: "Postgres", read: "read by primary key", write: "single-row insert", clock: "mean", how: "`pg_stat_statements`, plus the log's write and flush for an insert. It leaves out reading the request and sending the reply", absent: "data too big for memory, real queries, a flush to a cloud disk and a standby to copy to" },
  mysql: { type: "database", name: "MySQL", read: "read by primary key", write: "single-row insert", clock: "mean", how: "its statement summary, which includes the commit", absent: "data too big for memory, real queries, a flush to a cloud disk and a replica to copy to" },
  cassandra: { type: "database", name: "Cassandra", read: "single-partition read", write: "single-partition write", clock: "mean", how: "its running totals for client requests. They leave out reading the request and sending the reply", absent: "rows spread over several files, data too big for memory, and answers from more than one copy" },
  kafka: { type: "queue", name: "Kafka", write: "one message stored", clock: "client", how: "the whole round trip of a produce request, because the catalogue cites what a producer waits. There is one broker, so it never waits for a copy on another, which a real cluster does", absent: "the network between two machines, and copies on other brokers" },
  opensearch: { type: "search_index", name: "OpenSearch", read: "one-word search", write: "one document indexed", clock: "mean", how: "its search and indexing statistics. They leave out parsing the request and flushing the log", absent: "a large index, longer documents, real queries and several shards" },
  nginx: { type: "load_balancer", name: "NGINX", read: "one request passed on", clock: "cpu", how: "its processor time, shared over the requests", absent: "encryption and larger replies" },
  kong: { type: "api_gateway", name: "Kong", read: "one request passed on, with a key check and a rate limit", clock: "cpu", how: "its processor time, shared over the requests", absent: "encryption and more plugins" },
  node: { type: "app_server", name: "Node", read: "one query, JSON out", write: "a read, an update, JSON out", clock: "cpu", how: "its processor time, shared over the requests. The service does nothing but the query, so a real one takes longer", absent: "the product's own work" },
  go: { type: "app_server", name: "Go", read: "one query, JSON out", write: "a read, an update, JSON out", clock: "cpu", how: "the same service and the same clock as Node", absent: "the product's own work" },
} as const satisfies Record<string, Engine>;
export const MEASURABLE: string[] = Object.entries(ENGINE).map(([id, e]) => `${e.type}/${id}`);
const opName = (engine: keyof typeof ENGINE, op: "read" | "write") => (ENGINE[engine] as Engine)[op] ?? op;

const profileRange = (engine: keyof typeof ENGINE, op: "read" | "write"): Range => getProfile(ENGINE[engine].type, engine)[op === "read" ? "readMs" : "writeMs"];

type Knee = NonNullable<Raw["engines"][number]["knee"]>;
// The steps that say something about the engine. One where requests never finished does not, and nor
// does one where empty requests backed up too: there the generator or the network had run out.
export const tested = (knee: Knee) => knee.steps.filter((s) => s.unfinished === 0 && !(s.empty && s.empty.latency.p50 > 10 * (knee.steps[0].empty?.latency.p50 ?? Infinity)));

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
    for (const s of e.knee ? tested(e.knee) : []) {
      const p = predict(e.knee!.serviceMs, e.knee!.conns, s);
      const at = `point reads at ${perSecond(s.rate)} a second`;
      rows.push({ part: "queueing", component: ENGINE[e.engine].name, metric: `${at}, p50`, unit: "ms", simulated: p.p50Ms, measured: s.latency.p50 });
      rows.push({ part: "queueing", component: ENGINE[e.engine].name, metric: `${at}, p99`, unit: "ms", simulated: p.p99Ms, measured: s.latency.p99 });
    }
  }
  for (const e of raw.engines) {
    // What the catalogue gives one partition, beside the run with the most senders that is no kinder than
    // its own assumption: so many requests in flight, each carrying one message.
    const p = getProfile(ENGINE[e.engine].type, e.engine);
    const fair = e.appends?.filter((x) => x.perRequest === 1 && x.conns <= p.defaults.concurrency).sort((a, b) => b.conns - a.conns)[0];
    for (const a of fair ? [fair] : [])
      rows.push({ part: "rate", component: ENGINE[e.engine].name, metric: `messages one partition takes, ${a.conns} senders`, unit: "a second", simulated: (p.defaults.concurrency / p.writeMs.typical) * 1000, measured: a.perSecond });
  }
  return { measuredOn: raw.measuredOn, machine: raw.machine, rows };
}

const table = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
const faster = (r: Measured["rows"][number]) => (r.measured < r.range!.low ? "faster than the range on a laptop" : r.measured > r.range!.high ? "slower than the range on a laptop" : "inside the range on a laptop");
const list = (xs: number[]) => { const [a, b] = [num(Math.min(...xs)), num(Math.max(...xs))]; return a === b ? a : `${a} to ${b}`; };
// What a figure's source says it covers. Some write times only point at the read's.
const covers = (o: Op) => {
  const [own, read] = [o.op, "read" as const].map((op) => parseSource(profileRange(o.engine, op).source).text);
  return (/^the same /.test(own) ? read : own) || "the note gives only a link";
};

type Op = { engine: keyof typeof ENGINE; op: "read" | "write"; ms: number; typical: number; phase: Phase };
const opsOf = (raw: Raw): Op[] => raw.engines.flatMap((e) => e.ops.map((o) => ({ engine: e.engine, op: o.op, ms: o.insideMs, typical: profileRange(e.engine, o.op).typical, phase: o })));

// Every pair a learner could weigh up: two products that do the same job, or one product's read and
// write. Only within one kind of clock, since the clocks leave different things out.
export function ratios(raw: Raw): { label: string; simulated: number; measured: number; agree: boolean }[] {
  const ops = opsOf(raw);
  const side = (r: number) => (r > 1.25 ? 1 : r < 0.8 ? -1 : 0); // within a quarter counts as even
  return ops.flatMap((a, i) => ops.slice(i + 1).flatMap((b) => {
    const [x, y] = [ENGINE[a.engine], ENGINE[b.engine]];
    const same = a.engine === b.engine;
    if (x.type !== y.type || x.clock !== y.clock || (!same && a.op !== b.op)) return [];
    const simulated = b.typical / a.typical, measured = b.ms / a.ms;
    return [{ label: same ? `${x.name}: ${opName(b.engine, b.op)}, against ${opName(a.engine, a.op)}` : `${y.name} against ${x.name}: ${opName(a.engine, a.op)}`, simulated, measured, agree: side(simulated) === side(measured) }];
  }));
}

// Each step's p99 beside the simulator's, and roughly the least of any gap that the harness made. Two separate
// estimates, each of which misses something, so the larger is a floor: the generator's own pauses, and
// how far an empty request at the same rate fell behind what the simulator gives an empty request.
export function tailGap(knee: Knee) {
  const idle = knee.steps[0].empty?.held.mean;
  return tested(knee).map((s) => {
    const p = predict(knee.serviceMs, knee.conns, s);
    const gap = s.latency.p99 - p.p99Ms;
    const parts = [s.without && s.latency.p99 - s.without.p99, s.empty && idle && s.empty.latency.p99 - predict(idle, knee.conns, s).p99Ms].filter((x) => typeof x === "number");
    return {
      rate: s.rate, busy: (s.rate * s.held.mean) / 1000 / knee.conns, simP50: p.p50Ms, p50: s.latency.p50, simulated: p.p99Ms, measured: s.latency.p99, without: s.without?.p99, empty: s.empty?.latency.p99,
      ours: gap > 0 && parts.length ? Math.min(1, Math.max(0, ...parts) / gap) : undefined,
    };
  });
}

const FLOOR = "A laptop with everything in memory gives a floor. A figure under a production range neither proves nor disproves that range.";
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function markdown(raw: Raw, measured: Measured): string {
  const service = measured.rows.filter((r) => r.part === "service");
  const ops = opsOf(raw);
  const missed = service.filter((r) => faster(r) !== "inside the range on a laptop");
  const pairs = ratios(raw);
  const agree = pairs.filter((p) => p.agree).length;
  const knee = raw.engines.find((e) => e.knee)?.knee;
  const gaps = knee ? tailGap(knee) : [];
  const [under, over] = [gaps.filter((g) => g.measured <= g.simulated), gaps.filter((g) => g.measured > g.simulated)];
  const dropped = knee?.steps.filter((s) => !tested(knee).includes(s)) ?? [];
  const appends = raw.engines.find((e) => e.appends)?.appends;
  const rate = measured.rows.find((r) => r.part === "rate");
  const images = Object.entries(raw.images).map(([k, v]) => `${k} \`${v}\``).join(", ");
  // p99 over p50 for one request on an idle box, seen by the client.
  const spread = ops.map((o) => o.phase.latency.p99 / o.phase.latency.p50);
  const emptySpread = raw.engines.map((e) => e.noop.latency.p99 / e.noop.latency.p50);
  return `# The simulator against real software
${raw.dry ? "\n**A dry run: far too short to mean anything.**\n" : ""}
Measured on ${raw.measuredOn}, on ${raw.machine}, in Docker ${raw.docker}. To repeat it: \`node scripts/calibrate/run.mjs --full\`.

## What this run can test

- **Which of two things is faster, and by how much.** Both ran on the same machine, so its speed cancels out.
- **The shape of the slow tail:** how far the slowest requests fall behind the usual one, and how that grows as a box fills up.

It cannot test whether the catalogue's times are right for production. ${FLOOR}

## Ratios between engines

${pairs.length ? `The catalogue and the measurement agree on which is faster in ${agree} of ${pairs.length} pairs, counting anything within a quarter as even. A ratio of 4 means the first takes four times as long.

${table(["Pair", "Catalogue", "Measured", "Agree?"], pairs.map((p) => [p.label, num(p.simulated), num(p.measured), p.agree ? "Yes" : "No"]))}` : "Too few engines ran to compare."}

## The slow tail

**On an idle box.** The slowest request in a hundred took ${list(spread)} times as long as the usual one, seen by the client. For an empty request the figure is ${list(emptySpread)}, so on an idle box much of the tail is the network, the virtual machine and the load generator, and not the engine. The simulator draws service times whose slowest in a hundred is 6.6 times the usual one.
${knee ? `
**As one box fills up.** Postgres point reads over ${knee.conns} connections. The simulator was given the time a read held its connection at a light load, ${num(knee.serviceMs)} ms, and ${knee.conns} workers, so this tests the queueing and not the catalogue.

${table(["Requests a second", "Busy", "p50 simulated", "p50 measured", "p99 simulated", "p99 measured", "p99 without the generator's pauses", "Empty request, p99", "Harness's share of the p99 gap"], gaps.map((g) => [perSecond(g.rate), pct(g.busy), ...[g.simP50, g.p50, g.simulated, g.measured, g.without, g.empty].map((v) => (v === undefined ? "–" : `${num(v)} ms`)), g.measured <= g.simulated ? "No gap" : g.ours === undefined ? "–" : g.ours === 1 ? "All of it" : `About ${pct(g.ours)} or more`]))}
${dropped.length ? `\nLeft out: ${dropped.map((s) => `${perSecond(s.rate)} a second`).join(", ")}. There requests never finished, or empty requests backed up too, so the load generator and the local network had run out and not Postgres.\n` : ""}${under.length ? `\nUp to ${pct(Math.max(...under.map((g) => g.busy)))} busy the simulated p99 was the higher one, by ${list(under.map((g) => g.simulated / g.measured))} times.` : ""}${over.length ? ` From ${pct(Math.min(...over.map((g) => g.busy)))} busy the measured p99 was higher, by ${list(over.map((g) => g.measured / g.simulated))} times.` : ""}

How much of that gap is ours is estimated in two ways, and the table gives the larger. One takes out the load generator's own pauses of over half a millisecond and works the same requests through the line again. The other sends empty requests at the same rate, whose tail is all network, virtual machine and generator. Each misses something the other sees, so read the share as a rough floor.

The slow tail here is waiting and not slow work. Across these steps the slowest read in a hundred held its connection for ${list(tested(knee).map((s) => s.held.p99 / s.held.mean))} times the average, where the simulator's draw gives 4.6. What makes the tail is a short pause somewhere, the line that builds behind it, and the time that line takes to clear. This run cannot say how often a production server pauses.

**The simulator leaves pauses out, by design.** Below a third busy its p99 was the higher one, and above that much of the gap was this test's own doing, so nothing here shows that its p99 is too hopeful. Adding pauses would fail more designs on a guess about how often they happen. Real servers do pause, for garbage collection or a noisy neighbour, so leave room above a p99 the simulator gives for a box that is nearly full.
` : ""}${appends ? `
## What one Kafka partition takes

Every sender waits for its reply before it sends again. ${rate ? `The simulator gives a partition ${perSecond(rate.simulated)} messages a second, with ${getProfile("queue", "kafka").defaults.concurrency} in flight; with ${appends.find((a) => a.perRequest === 1 && a.perSecond === rate.measured)!.conns} in flight, this one took ${perSecond(rate.measured)}. ` : ""}The load generator is one program, so the partition may have had room for more. Against that, this is one broker that keeps no copies, and a cluster with three copies would take fewer from senders that wait.

${table(["Senders", "Messages a request", "Messages a second"], appends.map((a) => [String(a.conns), String(a.perRequest), perSecond(a.perSecond)]))}
` : ""}
## Times for one operation, on a laptop

${FLOOR} ${missed.length ? `${missed.length} of ${service.length} operations fell outside, listed here for the Lead; the catalogue is unchanged.` : "Every one fell inside the catalogue's range."} The catalogue leaves the network out of these times and charges it to the arrows, except where its source counts a round trip.

${table(["Operation", "Catalogue (low–high)", "Measured", "Client waited, p50", "Direction"], service.map((r, i) => [`${r.component}, ${r.metric}`, `${num(r.simulated)} ms (${range(r.range!)})`, `${num(r.measured)} ms`, `${num(ops[i].phase.latency.p50)} ms`, faster(r)[0].toUpperCase() + faster(r).slice(1)]))}

What each catalogue figure rests on, in the words of its source note, and what production has that this run did not:

${table(["Operation", "The catalogue's source", "Not in this run"], ops.map((o) => [`${ENGINE[o.engine].name}, ${opName(o.engine, o.op)}`, covers(o), ENGINE[o.engine].absent]))}
${raw.failed?.length ? `\nNot measured, because it would not run: ${raw.failed.map((f) => `${f.engine} (${f.why})`).join("; ")}.\n` : ""}
## Method

- One engine ran at a time, on its own processor cores. The load came from a second container on the same network.
- The load is open loop. Every request has a time it is due, set in advance, and its latency counts from then, so a slow reply cannot hide the requests queued behind it.
- One operation's time comes from the clock nearest to what the catalogue counts. Some clocks leave part of the work out, so the table above also shows what the client waited in all:
${raw.engines.map((e) => `  - ${ENGINE[e.engine].name}: ${ENGINE[e.engine].how}.`).join("\n")}
- This is a laptop, in a virtual machine. Disk flushes in particular are not those of a cloud server.
- The data is small (100,000 short rows or documents) and always in memory, and each operation is the simplest of its kind. Real queries take longer.
${raw.note ? `- ${raw.note}\n` : ""}- Images: ${images}.
`;
}
