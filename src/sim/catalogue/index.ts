// The catalogue: one profile per id in PROFILES, plus a cost per protocol. Every number is a range
// (low, typical, high) with its source. The analytical layer and the DES use `typical`; the Monte
// Carlo layer samples each range. These are teaching estimates (ADR 0004: rankings are reliable,
// absolute numbers within roughly 20 to 50%), not measurements of any one deployment.
import { PROFILES, type ComponentType, type Protocol } from "@/src/contracts";

export type Range = { low: number; typical: number; high: number; source: string };

export type LlmFigures = {
  ttftMs: Range; // time to first token
  outputTokensPerS: Range;
  usdPerMInputTokens: Range;
  usdPerMOutputTokens: Range;
  inputTokens: number; // defaults when the node sets none
  outputTokens: number;
};

export type Profile = {
  type: ComponentType;
  id: string;
  // Mean service time per call on one worker, excluding the network (edges carry that).
  readMs: Range;
  writeMs: Range;
  // Coefficient of variation of service time. 1 = exponential (M/M/c); otherwise lognormal.
  serviceCv: number;
  usdPerInstanceMonth: Range;
  usdPerCall: Range;
  defaults: { instances: number; concurrency: number; consumers: number; source: string };
  hitRate?: Range; // caches only
  llm?: LlmFigures; // llm_call only: service time = ttft + outputTokens / speed
};

const r = (low: number, typical: number, high: number, source: string): Range => ({ low, typical, high, source });
const fixed = (v: number, source: string) => r(v, v, v, source);

const GENERIC = "model profile (src/contracts/components.ts): exponential service, mean params.serviceMs; no cost";
const FREE = fixed(0, "no per-call charge");
const LATENCY_NUMBERS = "https://gist.github.com/jboner/2841832";
const EC2 = "https://aws.amazon.com/ec2/pricing/on-demand/ (2 to 4 vCPU Graviton, 730 h a month)";
const RDS = "https://aws.amazon.com/rds/postgresql/pricing/ (db.m7g/db.r7g large, single-AZ, plus storage)";
const ELASTICACHE = "https://aws.amazon.com/elasticache/pricing/ (cache.m7g/r7g large node, 730 h)";
const REDIS_BENCH = "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/";
const ARTIFICIAL_ANALYSIS = "https://artificialanalysis.ai/methodology/performance-benchmarking";

const generic = (type: ComponentType, serviceMs: number, concurrency: number): Profile => ({
  type,
  id: "generic",
  readMs: fixed(serviceMs, GENERIC),
  writeMs: fixed(serviceMs, GENERIC),
  serviceCv: 1,
  usdPerInstanceMonth: fixed(0, GENERIC),
  usdPerCall: FREE,
  defaults: { instances: 1, concurrency, consumers: 1, source: GENERIC },
  ...(type === "cache" ? { hitRate: fixed(0.8, `${GENERIC}; hit rate is workload-dependent, set hitRate`) } : {}),
});

export const CATALOGUE: Record<ComponentType, Record<string, Profile>> = {
  client: {
    // Clients only generate load: no service time, no cost.
    browser: {
      type: "client",
      id: "browser",
      readMs: fixed(0, "the client is the load source"),
      writeMs: fixed(0, "the client is the load source"),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "runs on the user's device"),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 1, consumers: 1, source: "the client is the load source" },
    },
  },
  load_balancer: {
    generic: generic("load_balancer", 0.5, 16),
    nginx: {
      type: "load_balancer",
      id: "nginx",
      readMs: r(0.02, 0.05, 0.2, "https://www.nginx.com/blog/testing-the-performance-of-nginx-and-nginx-plus-web-servers/ (tens of thousands of proxied requests/s per core)"),
      writeMs: r(0.02, 0.05, 0.2, "same as reads: proxying cost does not depend on the operation"),
      serviceCv: 1,
      usdPerInstanceMonth: r(30, 53, 120, EC2),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 4, consumers: 1, source: "https://nginx.org/en/docs/ngx_core_module.html#worker_processes (one worker per core, 4 vCPU)" },
    },
    aws_alb: {
      type: "load_balancer",
      id: "aws_alb",
      readMs: r(0.5, 1, 5, `${LATENCY_NUMBERS} (an extra in-region hop; ALB scales out itself)`),
      writeMs: r(0.5, 1, 5, `${LATENCY_NUMBERS} (an extra in-region hop; ALB scales out itself)`),
      serviceCv: 1,
      usdPerInstanceMonth: r(16, 25, 60, "https://aws.amazon.com/elasticloadbalancing/pricing/ ($0.0225 an hour plus LCUs)"),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 1000, consumers: 1, source: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/introduction.html (managed, scales with load)" },
    },
  },
  app_server: {
    generic: generic("app_server", 10, 1),
    node: {
      type: "app_server",
      id: "node",
      readMs: r(1, 5, 20, "https://www.techempower.com/benchmarks/ (Node.js single-query and fortunes rounds: thousands of requests/s per core)"),
      writeMs: r(2, 8, 30, "https://www.techempower.com/benchmarks/ (Node.js update rounds)"),
      serviceCv: 1,
      usdPerInstanceMonth: r(30, 53, 120, EC2),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 1, consumers: 1, source: "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick (one event loop: CPU work runs one request at a time)" },
    },
    go: {
      type: "app_server",
      id: "go",
      readMs: r(0.5, 2, 10, "https://www.techempower.com/benchmarks/ (Go frameworks, single-query round)"),
      writeMs: r(1, 4, 15, "https://www.techempower.com/benchmarks/ (Go frameworks, update round)"),
      serviceCv: 1,
      usdPerInstanceMonth: r(60, 106, 200, EC2),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 4, consumers: 1, source: "https://pkg.go.dev/runtime#GOMAXPROCS (one OS thread per core, 4 vCPU)" },
    },
  },
  cache: {
    generic: generic("cache", 1, 1),
    redis: {
      type: "cache",
      id: "redis",
      readMs: r(0.005, 0.01, 0.05, `${REDIS_BENCH} (70k to 140k GET/s on one connection, single-threaded)`),
      writeMs: r(0.005, 0.012, 0.06, `${REDIS_BENCH} (SET throughput close to GET)`),
      serviceCv: 1,
      usdPerInstanceMonth: r(80, 115, 250, ELASTICACHE),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 1, consumers: 1, source: "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/ (commands run on one thread)" },
      hitRate: r(0.7, 0.9, 0.99, "workload-dependent assumption; set hitRate on the node"),
    },
    memcached: {
      type: "cache",
      id: "memcached",
      readMs: r(0.005, 0.01, 0.05, "https://github.com/memcached/memcached/wiki/Performance (hundreds of thousands of ops/s across threads)"),
      writeMs: r(0.005, 0.012, 0.06, "https://github.com/memcached/memcached/wiki/Performance"),
      serviceCv: 1,
      usdPerInstanceMonth: r(80, 115, 250, ELASTICACHE),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 4, consumers: 1, source: "https://github.com/memcached/memcached/wiki/ConfiguringServer (-t, default 4 worker threads)" },
      hitRate: r(0.7, 0.9, 0.99, "workload-dependent assumption; set hitRate on the node"),
    },
  },
  database: {
    generic: generic("database", 5, 1),
    postgres: {
      type: "database",
      id: "postgres",
      readMs: r(0.1, 0.5, 2, "https://www.postgresql.org/docs/current/pgbench.html (select-only runs: tens of thousands of indexed reads/s on a few cores)"),
      writeMs: r(0.5, 2, 10, "https://www.postgresql.org/docs/current/wal-reliability.html (each commit waits for a WAL flush)"),
      serviceCv: 1,
      usdPerInstanceMonth: r(120, 250, 500, RDS),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 8, consumers: 1, source: "https://wiki.postgresql.org/wiki/Number_Of_Database_Connections (useful active connections near 2x cores)" },
    },
    mysql: {
      type: "database",
      id: "mysql",
      readMs: r(0.1, 0.5, 2, "https://dev.mysql.com/doc/refman/8.4/en/optimization-indexes.html (indexed point reads from the buffer pool)"),
      writeMs: r(0.5, 2, 10, "https://dev.mysql.com/doc/refman/8.4/en/innodb-parameters.html#sysvar_innodb_flush_log_at_trx_commit (flush per commit)"),
      serviceCv: 1,
      usdPerInstanceMonth: r(120, 250, 500, "https://aws.amazon.com/rds/mysql/pricing/ (db.m7g/db.r7g large, single-AZ)"),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 8, consumers: 1, source: "https://dev.mysql.com/doc/refman/8.4/en/innodb-parameters.html#sysvar_innodb_thread_concurrency" },
    },
    cassandra: {
      type: "database",
      id: "cassandra",
      readMs: r(0.5, 2, 5, "https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html (reads may merge several SSTables)"),
      writeMs: r(0.1, 0.5, 2, "https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html (writes append to the commit log and memtable)"),
      serviceCv: 1,
      usdPerInstanceMonth: r(200, 300, 600, `${EC2} (i4i.xlarge-class storage node)`),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 16, consumers: 1, source: "https://cassandra.apache.org/doc/latest/cassandra/managing/configuration/cass_yaml_file.html (concurrent_reads 32, concurrent_writes 32; half for mixed load)" },
    },
  },
  queue: {
    generic: generic("queue", 1, 1),
    kafka: {
      type: "queue",
      id: "kafka",
      readMs: r(1, 2, 10, "https://www.confluent.io/blog/kafka-fastest-messaging-system/ (produce latency of a few ms with acks=all)"),
      writeMs: r(1, 2, 10, "https://www.confluent.io/blog/kafka-fastest-messaging-system/ (produce latency of a few ms with acks=all)"),
      serviceCv: 1,
      usdPerInstanceMonth: r(20, 50, 150, "https://aws.amazon.com/msk/pricing/ (a partition's share of a kafka.m7g.large broker)"),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 8, consumers: 1, source: "https://kafka.apache.org/documentation/#producerconfigs_max.in.flight.requests.per.connection (several in-flight produce requests per partition)" },
    },
    sqs: {
      type: "queue",
      id: "sqs",
      readMs: r(5, 15, 40, "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-short-and-long-polling.html (an HTTPS API call per send)"),
      writeMs: r(5, 15, 40, "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-short-and-long-polling.html"),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "https://aws.amazon.com/sqs/pricing/ (no instance charge)"),
      usdPerCall: r(1.2e-6, 1.2e-6, 1.5e-6, "https://aws.amazon.com/sqs/pricing/ ($0.40 per million requests; send, receive and delete per message)"),
      defaults: { instances: 1, concurrency: 1000, consumers: 1, source: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html (nearly unlimited throughput for standard queues)" },
    },
  },
  llm_call: {
    generic: { ...generic("llm_call", 1000, 50), defaults: { instances: 1, concurrency: 50, consumers: 1, source: `${GENERIC}; concurrency stands for a provider rate limit` } },
    claude_haiku: llm("claude_haiku", r(300, 600, 1500, ARTIFICIAL_ANALYSIS), r(80, 150, 250, ARTIFICIAL_ANALYSIS), 1, 5, "https://www.anthropic.com/pricing (Haiku 4.5: $1 input, $5 output per million tokens)"),
    claude_sonnet: llm("claude_sonnet", r(600, 1200, 3000, ARTIFICIAL_ANALYSIS), r(40, 60, 100, ARTIFICIAL_ANALYSIS), 3, 15, "https://www.anthropic.com/pricing (Sonnet 4.5: $3 input, $15 output per million tokens)"),
    gemini_flash_lite: llm("gemini_flash_lite", r(200, 400, 1000, ARTIFICIAL_ANALYSIS), r(150, 250, 400, ARTIFICIAL_ANALYSIS), 0.1, 0.4, "https://ai.google.dev/gemini-api/docs/pricing (2.5 Flash-Lite: $0.10 input, $0.40 output per million tokens)"),
  },
};

function llm(id: string, ttftMs: Range, outputTokensPerS: Range, usdIn: number, usdOut: number, priceSource: string): Profile {
  const ms = ttftMs.typical + (200 / outputTokensPerS.typical) * 1000;
  const derived = "derived: ttft + outputTokens / speed (see llm)";
  return {
    type: "llm_call",
    id,
    readMs: fixed(ms, derived),
    writeMs: fixed(ms, derived),
    // Generation time varies far less than an exponential would: lognormal with a modest spread.
    serviceCv: 0.3,
    usdPerInstanceMonth: fixed(0, "pay per token, no instance"),
    usdPerCall: fixed(0, "derived from token prices (see llm)"),
    defaults: { instances: 1, concurrency: 50, consumers: 1, source: "https://docs.anthropic.com/en/api/rate-limits (concurrency stands for the provider rate limit)" },
    llm: {
      ttftMs,
      outputTokensPerS,
      usdPerMInputTokens: r(usdIn, usdIn, usdIn * 1.25, priceSource),
      usdPerMOutputTokens: r(usdOut, usdOut, usdOut * 1.25, priceSource),
      inputTokens: 1000,
      outputTokens: 200,
    },
  };
}

// Round-trip cost of one call along an edge, in ms, split evenly between request and reply.
export const PROTOCOL_RTT_MS: Record<Protocol, Range> = {
  inproc: fixed(0, "in-process call: nothing on the wire"),
  http1_json: r(0.4, 1, 3, `${LATENCY_NUMBERS} (0.5 ms in-datacentre round trip) plus JSON encode and parse; https://grpc.io/blog/mobile-benchmarks/`),
  grpc: r(0.3, 0.6, 2, `${LATENCY_NUMBERS} (0.5 ms round trip) plus protobuf, about 3x cheaper to serialise than JSON: https://grpc.io/blog/mobile-benchmarks/`),
};

export function getProfile(type: ComponentType, id: string): Profile {
  const p = CATALOGUE[type]?.[id];
  if (!p) throw new Error(`no catalogue profile ${type}/${id}`);
  return p;
}

export const allProfiles = (): Profile[] =>
  (Object.keys(PROFILES) as ComponentType[]).flatMap((t) => PROFILES[t].map((id) => getProfile(t, id)));
