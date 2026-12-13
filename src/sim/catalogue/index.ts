// The catalogue: one profile per id in PROFILES, plus a cost per protocol. Every number is a range
// (low, typical, high) with its source. The analytical layer and the DES use `typical`; the Monte
// Carlo layer samples each range. These are teaching estimates (ADR 0004: rankings are reliable,
// absolute numbers within roughly 20 to 50%), not measurements of any one deployment.
import { PROFILES, type ComponentType, type Protocol } from "@/src/contracts";

export type Range = { low: number; typical: number; high: number; source: string };
// A price, from the seller's own published list: the region it is for and the day it was read. `London`
// is eu-west-2 for AWS and europe-west2 for Google; `global` is for sellers with one price everywhere.
export type Price = Range & { region: "London" | "global"; checked: string };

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
  usdPerInstanceMonth: Price | Range; // one machine of `product`, sized for the work `defaults` gives it
  product?: string; // what is rented, as the bill names it
  // The smallest cluster worth running, where one box on the board is several machines. `copies`: machines
  // for each unit drawn (a Redis primary and its replica). `min`: the least in all. `unitsPerMachine`: how
  // many units share one, where a unit is not a machine (a Kafka partition).
  cluster?: { min: number; copies: number; unitsPerMachine?: number; source: string };
  disk?: { gb: number; usdPerGbMonth: Price; source: string }; // on each machine, where the price leaves it out
  usdPerCall: Range;
  defaults: { instances: number; concurrency: number; consumers: number; source: string };
  hitRate?: Range; // caches and CDNs
  llm?: LlmFigures; // llm_call only: service time = ttft + outputTokens / speed
  usdPerWriteCall?: Range; // when writes are priced apart from reads (object stores); else usdPerCall
  usdPerGbMonth?: Range; // object stores: storage, times params.storedGb
  storedGb?: number; // object stores: default when the node sets none
  missPenaltyMs?: Range; // CDNs: the edge-to-origin round trip a miss adds before the next arrows
  indexLagMs?: Range; // search indexes: time until a write becomes searchable (reported, not waited on)
  limitRps?: number; // rate limiters: default limit when the node sets none (a policy, not a measurement)
};

const r = (low: number, typical: number, high: number, source: string): Range => ({ low, typical, high, source });
const fixed = (v: number, source: string) => r(v, v, v, source);
const HOURS = 730; // the month cloud price lists use
const CHECKED = "2026-12-13";
const price = (low: number, typical: number, high: number, url: string, says: string, region: Price["region"] = "London"): Price => ({ low, typical, high, source: `${url} (${says})`, region, checked: CHECKED });
// `hourly` as the AWS price list for eu-west-2 gives it. `high`: the next size or family up that does the same work.
const rent = (hourly: number, url: string, says: string, high = hourly): Price => price(hourly * HOURS, hourly * HOURS, high * HOURS, url, `${says}: $${hourly} an hour on demand in London, ${HOURS} hours a month`);

const GENERIC = "model profile (src/contracts/components.ts): exponential service, mean params.serviceMs; no cost";
const FREE = fixed(0, "no per-call charge");
const LATENCY_NUMBERS = "https://gist.github.com/jboner/2841832";
const EC2_URL = "https://aws.amazon.com/ec2/pricing/on-demand/";
const EC2_4 = rent(0.1717, EC2_URL, "c7g.xlarge, 4 vCPU", 0.1887); // high: m7g.xlarge
const EC2_2 = rent(0.0859, EC2_URL, "c7g.large, 2 vCPU", 0.0944); // high: m7g.large
const RDS = (engine: string) => rent(0.3904, `https://aws.amazon.com/rds/${engine}/pricing/`, "db.m7g.xlarge, 4 vCPU, single-AZ");
const RDS_DISK = (engine: string) => ({ gb: 100, usdPerGbMonth: price(0.133, 0.133, 0.133, `https://aws.amazon.com/rds/${engine}/pricing/`, "gp3 storage, single-AZ: $0.133 per GB-month in London"), source: "100 GB a copy: our figure, for practice" });
const ELASTICACHE_URL = "https://aws.amazon.com/elasticache/pricing/";
const REDIS_NODE = rent(0.182, ELASTICACHE_URL, "cache.m7g.large node");
const REDIS_PAIR = { min: 2, copies: 2, source: "https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/AutoFailover.html (surviving the loss of a node takes a primary and at least one replica in another zone)" };
const REDIS_BENCH = "https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/";
const ARTIFICIAL_ANALYSIS = "https://artificialanalysis.ai/methodology/performance-benchmarking";
const WONDERNETWORK = "https://wondernetwork.com/pings (inter-region round trips: tens of ms within a continent, 70 to 150 ms across an ocean)";
const S3_PERF = "https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html (small-object latency of roughly 100 to 200 ms; 5,500 GET and 3,500 PUT a second per prefix, prefixes unlimited)";
const ES_THREADS = "https://www.elastic.co/guide/en/elasticsearch/reference/current/modules-threadpool.html (search pool: cores x 3 / 2 + 1 threads)";
const ES_NRT = "https://www.elastic.co/guide/en/elasticsearch/reference/current/near-real-time.html (refresh every 1 s by default; up to 30 s when idle)";
const OPENSEARCH_NODE = rent(0.418, "https://aws.amazon.com/opensearch-service/pricing/", "r7g.xlarge.search node, 4 vCPU");
const OPENSEARCH_PAIR = { min: 2, copies: 1, source: "https://docs.aws.amazon.com/opensearch-service/latest/developerguide/managedomains-multiaz.html (a copy of a shard has to sit on another node)" };
const OPENSEARCH_DISK = { gb: 100, usdPerGbMonth: price(0.1415, 0.1415, 0.1415, "https://aws.amazon.com/opensearch-service/pricing/", "gp3 storage: $0.1415 per GB-month in London"), source: "100 GB a node: our figure, for practice" };

const generic = (type: ComponentType, serviceMs: number, concurrency: number): Profile => ({
  type,
  id: "generic",
  readMs: fixed(serviceMs, GENERIC),
  writeMs: fixed(serviceMs, GENERIC),
  serviceCv: 1,
  usdPerInstanceMonth: fixed(0, GENERIC),
  usdPerCall: FREE,
  defaults: { instances: 1, concurrency, consumers: 1, source: GENERIC },
  ...(type === "cache" || type === "cdn" ? { hitRate: fixed(0.8, `${GENERIC}; hit rate is workload-dependent, set hitRate`) } : {}),
});

// The app server runtimes; the worker pool reuses them (a consumer is the same process).
const APP_NODE: Profile = {
  type: "app_server",
  id: "node",
  readMs: r(1, 5, 20, "https://www.techempower.com/benchmarks/ (Node.js single-query and fortunes rounds: thousands of requests/s per core)"),
  writeMs: r(2, 8, 30, "https://www.techempower.com/benchmarks/ (Node.js update rounds)"),
  serviceCv: 1,
  usdPerInstanceMonth: EC2_2,
  product: "c7g.large",
  usdPerCall: FREE,
  defaults: { instances: 1, concurrency: 1, consumers: 1, source: "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick (one event loop: CPU work runs one request at a time)" },
};
const APP_GO: Profile = {
  type: "app_server",
  id: "go",
  readMs: r(0.5, 2, 10, "https://www.techempower.com/benchmarks/ (Go frameworks, single-query round)"),
  writeMs: r(1, 4, 15, "https://www.techempower.com/benchmarks/ (Go frameworks, update round)"),
  serviceCv: 1,
  usdPerInstanceMonth: EC2_4,
  product: "c7g.xlarge",
  usdPerCall: FREE,
  defaults: { instances: 1, concurrency: 4, consumers: 1, source: "https://pkg.go.dev/runtime#GOMAXPROCS (one OS thread per core, 4 vCPU)" },
};

// The worker pool reuses the app server runtimes: a consumer is the same process, fed by a queue.
const asWorker = (p: Profile): Profile => ({ ...p, type: "worker" });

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
      usdPerInstanceMonth: EC2_4,
      product: "c7g.xlarge",
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 4, consumers: 1, source: "https://nginx.org/en/docs/ngx_core_module.html#worker_processes (one worker per core, 4 vCPU)" },
    },
    aws_alb: {
      type: "load_balancer",
      id: "aws_alb",
      readMs: r(0.5, 1, 5, `${LATENCY_NUMBERS} (an extra in-region hop; ALB scales out itself)`),
      writeMs: r(0.5, 1, 5, `${LATENCY_NUMBERS} (an extra in-region hop; ALB scales out itself)`),
      serviceCv: 1,
      usdPerInstanceMonth: rent(0.02646, "https://aws.amazon.com/elasticloadbalancing/pricing/", "Application Load Balancer, before capacity units"),
      product: "Application Load Balancer",
      usdPerCall: price(8.4e-9, 8.4e-9, 1.7e-8, "https://aws.amazon.com/elasticloadbalancing/pricing/", "capacity units: $0.0084 for each GB handled in London, at 1 KB a request and its reply together"),
      defaults: { instances: 1, concurrency: 1000, consumers: 1, source: "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/introduction.html (managed, scales with load)" },
    },
  },
  app_server: {
    generic: generic("app_server", 10, 1),
    node: APP_NODE,
    go: APP_GO,
  },
  cache: {
    generic: generic("cache", 1, 1),
    redis: {
      type: "cache",
      id: "redis",
      readMs: r(0.005, 0.01, 0.05, `${REDIS_BENCH} (70k to 140k GET/s on one connection, single-threaded)`),
      writeMs: r(0.005, 0.012, 0.06, `${REDIS_BENCH} (SET throughput close to GET)`),
      serviceCv: 1,
      usdPerInstanceMonth: REDIS_NODE,
      product: "cache.m7g.large",
      cluster: REDIS_PAIR,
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
      usdPerInstanceMonth: rent(0.363, ELASTICACHE_URL, "cache.m7g.xlarge node, 4 vCPU"),
      product: "cache.m7g.xlarge",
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
      usdPerInstanceMonth: RDS("postgresql"),
      product: "db.m7g.xlarge",
      disk: RDS_DISK("postgresql"),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 8, consumers: 1, source: "https://wiki.postgresql.org/wiki/Number_Of_Database_Connections (useful active connections near 2x cores)" },
    },
    mysql: {
      type: "database",
      id: "mysql",
      readMs: r(0.1, 0.5, 2, "https://dev.mysql.com/doc/refman/8.4/en/optimization-indexes.html (indexed point reads from the buffer pool)"),
      writeMs: r(0.5, 2, 10, "https://dev.mysql.com/doc/refman/8.4/en/innodb-parameters.html#sysvar_innodb_flush_log_at_trx_commit (flush per commit)"),
      serviceCv: 1,
      usdPerInstanceMonth: RDS("mysql"),
      product: "db.m7g.xlarge",
      disk: RDS_DISK("mysql"),
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 8, consumers: 1, source: "https://dev.mysql.com/doc/refman/8.4/en/innodb-parameters.html#sysvar_innodb_thread_concurrency" },
    },
    cassandra: {
      type: "database",
      id: "cassandra",
      readMs: r(0.5, 2, 5, "https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html (reads may merge several SSTables)"),
      writeMs: r(0.1, 0.5, 2, "https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html (writes append to the commit log and memtable)"),
      serviceCv: 1,
      usdPerInstanceMonth: rent(0.398, EC2_URL, "i4i.xlarge, 4 vCPU with its own fast disk"),
      product: "i4i.xlarge",
      cluster: { min: 3, copies: 3, source: "https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html (three copies of every row, each on its own node)" },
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
      usdPerInstanceMonth: rent(0.236, "https://aws.amazon.com/msk/pricing/", "kafka.m7g.large broker"),
      product: "kafka.m7g.large",
      cluster: { min: 3, copies: 3, unitsPerMachine: 1000, source: "https://docs.aws.amazon.com/msk/latest/developerguide/bestpractices.html (three brokers, each partition kept on all three, and up to 1,000 partitions with their copies on one kafka.m7g.large)" },
      disk: { gb: 100, usdPerGbMonth: price(0.116, 0.116, 0.116, "https://aws.amazon.com/msk/pricing/", "broker storage: $0.116 per GB-month in London"), source: "100 GB a broker: our figure, for practice" },
      usdPerCall: FREE,
      // Not how many requests a producer keeps in flight: it is set so that one partition takes a published
      // rate, 20 / 2 ms = 10,000 a second, which is 10 MB/s of 1 KB messages.
      defaults: { instances: 1, concurrency: 20, consumers: 1, source: "https://docs.confluent.io/cloud/current/clusters/cluster-types.html (planning guidance for one partition: about 5 to 6 MB/s in on most cluster types and 12 on Dedicated; we take 10 MB/s of 1 KB messages)" },
    },
    sqs: {
      type: "queue",
      id: "sqs",
      readMs: r(5, 15, 40, "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-short-and-long-polling.html (an HTTPS API call per send)"),
      writeMs: r(5, 15, 40, "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-short-and-long-polling.html"),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "https://aws.amazon.com/sqs/pricing/ (no instance charge)"),
      usdPerCall: price(1.2e-6, 1.2e-6, 1.2e-6, "https://aws.amazon.com/sqs/pricing/", "$0.40 per million requests in London; a send, a receive and a delete for each message"),
      defaults: { instances: 1, concurrency: 1000, consumers: 1, source: "https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html (nearly unlimited throughput for standard queues)" },
    },
  },
  llm_call: {
    generic: { ...generic("llm_call", 1000, 50), defaults: { instances: 1, concurrency: 50, consumers: 1, source: `${GENERIC}; concurrency stands for a provider rate limit` } },
    claude_haiku: llm("claude_haiku", r(300, 600, 1500, ARTIFICIAL_ANALYSIS), r(80, 150, 250, ARTIFICIAL_ANALYSIS), 1, 5, "https://platform.claude.com/docs/en/about-claude/pricing (Haiku 4.5: $1 input, $5 output per million tokens)"),
    claude_sonnet: llm("claude_sonnet", r(600, 1200, 3000, ARTIFICIAL_ANALYSIS), r(40, 60, 100, ARTIFICIAL_ANALYSIS), 3, 15, "https://platform.claude.com/docs/en/about-claude/pricing (Sonnet 4.5: $3 input, $15 output per million tokens)"),
    gemini_flash_lite: llm("gemini_flash_lite", r(200, 400, 1000, ARTIFICIAL_ANALYSIS), r(150, 250, 400, ARTIFICIAL_ANALYSIS), 0.1, 0.4, "https://ai.google.dev/gemini-api/docs/pricing (2.5 Flash-Lite: $0.10 input, $0.40 output per million tokens)"),
  },
  cdn: {
    // Latencies are measured from a client near an edge: a hit is the edge's own work; a miss adds the
    // trip back to the origin (missPenaltyMs) before the next arrows run. The client's own internet
    // round trip is the same with or without a CDN, so it is left out of both.
    generic: { ...generic("cdn", 1, 1000), missPenaltyMs: fixed(0, `${GENERIC}; no origin trip`) },
    cloudfront: {
      type: "cdn",
      id: "cloudfront",
      readMs: r(0.5, 1, 5, `${LATENCY_NUMBERS} (an edge hit is a memory or SSD read at the PoP)`),
      writeMs: r(0.5, 1, 5, "writes pass through the edge to the origin; the edge's own work is the same"),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "https://aws.amazon.com/cloudfront/pricing/ (no instance charge)"),
      usdPerCall: price(9e-7, 1.2e-6, 1.2e-6, "https://aws.amazon.com/cloudfront/pricing/", "$0.012 per 10,000 HTTPS requests from Europe; data sent out is its own line on the bill"),
      defaults: { instances: 1, concurrency: 10000, consumers: 1, source: "https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/cloudfront-limits.html (250,000 requests a second per distribution by default)" },
      hitRate: r(0.8, 0.9, 0.98, "workload-dependent assumption (static assets near the top); set hitRate on the node"),
      missPenaltyMs: r(20, 60, 150, WONDERNETWORK),
    },
    cloudflare: {
      type: "cdn",
      id: "cloudflare",
      readMs: r(0.5, 1, 5, `${LATENCY_NUMBERS} (an edge hit is a memory or SSD read at the PoP)`),
      writeMs: r(0.5, 1, 5, "writes pass through the edge to the origin"),
      serviceCv: 1,
      usdPerInstanceMonth: price(0, 25, 250, "https://www.cloudflare.com/plans/", "Free, Pro $25 or Business $250, billed monthly; flat, with no charge per request. A large service pays a contract price", "global"),
      product: "Pro plan",
      usdPerCall: fixed(0, "https://www.cloudflare.com/plans/ (flat plans)"),
      defaults: { instances: 1, concurrency: 10000, consumers: 1, source: "https://www.cloudflare.com/network/ (anycast network; capacity far above one origin)" },
      hitRate: r(0.8, 0.9, 0.98, "workload-dependent assumption; set hitRate on the node"),
      missPenaltyMs: r(20, 60, 150, WONDERNETWORK),
    },
  },
  object_store: {
    generic: { ...generic("object_store", 50, 10000), usdPerGbMonth: fixed(0, GENERIC), storedGb: 0 },
    s3: {
      type: "object_store",
      id: "s3",
      readMs: r(30, 100, 200, S3_PERF),
      writeMs: r(50, 150, 300, S3_PERF),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "https://aws.amazon.com/s3/pricing/ (no instance charge)"),
      usdPerCall: price(4.2e-7, 4.2e-7, 4.2e-7, "https://aws.amazon.com/s3/pricing/", "S3 Standard in London: $0.00042 per 1,000 GET"),
      usdPerWriteCall: price(5.3e-6, 5.3e-6, 5.3e-6, "https://aws.amazon.com/s3/pricing/", "S3 Standard in London: $0.0053 per 1,000 PUT"),
      usdPerGbMonth: price(0.022, 0.024, 0.024, "https://aws.amazon.com/s3/pricing/", "S3 Standard in London: $0.024 per GB-month for the first 50 TB"),
      storedGb: 100,
      defaults: { instances: 1, concurrency: 10000, consumers: 1, source: S3_PERF },
    },
    gcs: {
      type: "object_store",
      id: "gcs",
      readMs: r(30, 100, 200, "https://cloud.google.com/storage/docs/request-rate (scales per object name range; latency comparable to S3)"),
      writeMs: r(50, 150, 300, "https://cloud.google.com/storage/docs/request-rate"),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "https://cloud.google.com/storage/pricing (no instance charge)"),
      usdPerCall: price(4e-7, 4e-7, 4e-7, "https://cloud.google.com/storage/pricing", "Class B operations on Standard storage: $0.0004 per 1,000", "global"),
      usdPerWriteCall: price(5e-6, 5e-6, 5e-6, "https://cloud.google.com/storage/pricing", "Class A operations on Standard storage in one region: $0.005 per 1,000", "global"),
      usdPerGbMonth: price(0.023, 0.023, 0.023, "https://cloud.google.com/storage/pricing", "Standard storage in London, europe-west2: $0.023 per GB-month"),
      storedGb: 100,
      defaults: { instances: 1, concurrency: 10000, consumers: 1, source: "https://cloud.google.com/storage/docs/request-rate (no hard limit; ramps with traffic)" },
    },
  },
  search_index: {
    generic: { ...generic("search_index", 10, 4), indexLagMs: fixed(1000, ES_NRT) },
    elasticsearch: {
      type: "search_index",
      id: "elasticsearch",
      readMs: r(2, 10, 50, "https://www.elastic.co/guide/en/elasticsearch/reference/current/tune-for-search-speed.html (simple term queries in ms; aggregations far longer)"),
      writeMs: r(1, 5, 20, "https://www.elastic.co/guide/en/elasticsearch/reference/current/tune-for-indexing-speed.html (per-document indexing cost; bulk requests amortise it)"),
      serviceCv: 1,
      usdPerInstanceMonth: OPENSEARCH_NODE,
      product: "r7g.xlarge.search",
      cluster: OPENSEARCH_PAIR,
      disk: OPENSEARCH_DISK,
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 7, consumers: 1, source: `${ES_THREADS} (4 cores: 7 threads)` },
      indexLagMs: r(1000, 1000, 30000, ES_NRT),
    },
    opensearch: {
      type: "search_index",
      id: "opensearch",
      readMs: r(2, 10, 50, "https://opensearch.org/docs/latest/tuning-your-cluster/performance/ (same Lucene engine as Elasticsearch)"),
      writeMs: r(1, 5, 20, "https://opensearch.org/docs/latest/tuning-your-cluster/performance/"),
      serviceCv: 1,
      usdPerInstanceMonth: OPENSEARCH_NODE,
      product: "r7g.xlarge.search",
      cluster: OPENSEARCH_PAIR,
      disk: OPENSEARCH_DISK,
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 7, consumers: 1, source: "https://opensearch.org/docs/latest/install-and-configure/configuring-opensearch/thread-pool-settings/ (search pool: cores x 3 / 2 + 1)" },
      indexLagMs: r(1000, 1000, 30000, "https://opensearch.org/docs/latest/api-reference/index-apis/refresh/ (refresh every 1 s by default)"),
    },
  },
  api_gateway: {
    generic: generic("api_gateway", 2, 64),
    aws_api_gateway: {
      type: "api_gateway",
      id: "aws_api_gateway",
      readMs: r(2, 8, 30, "https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-metrics-and-dimensions.html (Latency minus IntegrationLatency is the gateway's own overhead)"),
      writeMs: r(2, 8, 30, "https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-metrics-and-dimensions.html"),
      serviceCv: 1,
      usdPerInstanceMonth: fixed(0, "https://aws.amazon.com/api-gateway/pricing/ (no instance charge)"),
      usdPerCall: price(1.04e-6, 1.04e-6, 3.5e-6, "https://aws.amazon.com/api-gateway/pricing/", "London, per million requests: HTTP APIs $1.04 after the first 300 million, $1.16 before; REST APIs up to $3.50"),
      defaults: { instances: 1, concurrency: 10000, consumers: 1, source: "https://docs.aws.amazon.com/apigateway/latest/developerguide/limits.html (10,000 requests a second per account and region by default)" },
    },
    kong: {
      type: "api_gateway",
      id: "kong",
      readMs: r(0.3, 1, 5, "https://docs.konghq.com/gateway/latest/production/sizing-guidelines/ (low single-digit ms proxy latency with common plugins)"),
      writeMs: r(0.3, 1, 5, "https://docs.konghq.com/gateway/latest/production/sizing-guidelines/"),
      serviceCv: 1,
      usdPerInstanceMonth: EC2_4,
      product: "c7g.xlarge",
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 4, consumers: 1, source: "https://docs.konghq.com/gateway/latest/reference/configuration/#nginx_worker_processes (one NGINX worker per core, 4 vCPU)" },
    },
  },
  worker: {
    generic: generic("worker", 20, 4),
    node: asWorker(APP_NODE),
    go: asWorker(APP_GO),
  },
  rate_limiter: {
    generic: { ...generic("rate_limiter", 0.1, 1000), limitRps: 100 },
    redis_token_bucket: {
      type: "rate_limiter",
      id: "redis_token_bucket",
      readMs: r(0.2, 0.5, 2, `${REDIS_BENCH} (one Lua script or INCR round trip per request)`),
      writeMs: r(0.2, 0.5, 2, `${REDIS_BENCH} (the same check for writes)`),
      serviceCv: 1,
      usdPerInstanceMonth: REDIS_NODE,
      product: "cache.m7g.large",
      cluster: REDIS_PAIR,
      usdPerCall: FREE,
      defaults: { instances: 1, concurrency: 64, consumers: 1, source: "https://redis.io/glossary/rate-limiting/ (a token bucket kept in Redis, checked once per request)" },
      limitRps: 1000,
    },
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
      usdPerMInputTokens: { ...r(usdIn, usdIn, usdIn * 1.25, priceSource), region: "global", checked: CHECKED } as Price,
      usdPerMOutputTokens: { ...r(usdOut, usdOut, usdOut * 1.25, priceSource), region: "global", checked: CHECKED } as Price,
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

// What the internet costs to send to, from London: the price falls as the month's total grows. `upToGb`
// is where each step ends. Data in is free.
export const EGRESS_STEPS: readonly { upToGb: number; usdPerGb: number }[] = [
  { upToGb: 10_240, usdPerGb: 0.09 },
  { upToGb: 51_200, usdPerGb: 0.085 },
  { upToGb: 153_600, usdPerGb: 0.07 },
  { upToGb: Infinity, usdPerGb: 0.05 },
];
export const EGRESS = price(0.05, 0.09, 0.09, EC2_URL, "data transfer out of London: $0.09 per GB for the first 10 TB a month, then $0.085, $0.07 and, past 150 TB, $0.05");

export function getProfile(type: ComponentType, id: string): Profile {
  const p = CATALOGUE[type]?.[id];
  if (!p) throw new Error(`no catalogue profile ${type}/${id}`);
  return p;
}

export const allProfiles = (): Profile[] =>
  (Object.keys(PROFILES) as ComponentType[]).flatMap((t) => PROFILES[t].map((id) => getProfile(t, id)));

// What a component does with a request, for the served-by check (src/sim/noroute.ts). A forwarder
// or compute node passes the request on or works on it, but holds nothing the request asks for, so a
// request can never end there. A CDN answers hits at the edge, yet a miss still needs an origin.
export type Role = "client" | "forwarder" | "compute" | "state" | "buffer" | "external";
export const ROLE: Record<ComponentType, Role> = {
  client: "client",
  load_balancer: "forwarder",
  api_gateway: "forwarder",
  rate_limiter: "forwarder",
  cdn: "forwarder",
  app_server: "compute",
  worker: "compute",
  database: "state",
  cache: "state",
  object_store: "state",
  search_index: "state",
  queue: "buffer",
  llm_call: "external",
};
