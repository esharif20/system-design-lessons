// Typed components and protocols. The whiteboard palette, the simulator catalogue, the scenario
// reference solutions and the reviewer all use these ids. Profile values (service times, costs)
// live in src/sim/catalogue, not here.
import { z } from "zod";

export const COMPONENT_TYPES = [
  "client",
  "load_balancer",
  "app_server",
  "cache",
  "database",
  "queue",
  "llm_call",
  "cdn",
  "object_store",
  "search_index",
  "api_gateway",
  "worker",
  "rate_limiter",
] as const;
export const ComponentType = z.enum(COMPONENT_TYPES);
export type ComponentType = z.infer<typeof ComponentType>;

// What each type does in the simulator, in one line. The reviewer and grader prompts are built from
// this, so a model reading a design knows every type the board can hold (a Record keeps it complete).
export const COMPONENT_ROLES: Record<ComponentType, string> = {
  client: "where requests start",
  load_balancer: "spreads requests over the instances behind it",
  app_server: "runs application code; instances times concurrency workers",
  cache: "answers hits from memory; misses go on to the next arrow",
  database: "durable storage; replicas serve reads, shards split data",
  queue: "holds messages until consumers take them; backlogs show as lag",
  llm_call: "a call to a language model; slow and priced per token",
  cdn: "an edge cache near users; hits answer at the edge, misses go to origin",
  object_store: "blob storage such as S3; fixed latency per request, priced per GB stored",
  search_index: "an inverted index for full-text queries; writes become searchable after a lag",
  api_gateway: "auth, routing and checks at the edge; small cost per request",
  worker: "a pool of queue consumers that does background jobs",
  rate_limiter: "rejects requests above a set rate as errors (429s), not as slow replies",
};

export const componentTypesPrompt = (): string =>
  ["Component types a design can use:", ...COMPONENT_TYPES.map((t) => `- ${t}: ${COMPONENT_ROLES[t]}`)].join("\n");

// Catalogue profile ids per type. "generic" has exponential service time with mean params.serviceMs
// (the M/M/1 and M/M/c test profile). Adding a profile is a catalogue change plus one id here.
export const PROFILES = {
  client: ["browser"],
  load_balancer: ["generic", "nginx", "aws_alb"],
  app_server: ["generic", "node", "go"],
  cache: ["generic", "redis", "memcached"],
  database: ["generic", "postgres", "mysql", "cassandra"],
  queue: ["generic", "kafka", "sqs"],
  llm_call: ["generic", "claude_haiku", "claude_sonnet", "gemini_flash_lite"],
  cdn: ["generic", "cloudfront", "cloudflare"],
  object_store: ["generic", "s3", "gcs"],
  search_index: ["generic", "elasticsearch", "opensearch"],
  api_gateway: ["generic", "aws_api_gateway", "kong"],
  worker: ["generic", "node", "go"],
  rate_limiter: ["generic", "redis_token_bucket"],
} as const satisfies Record<ComponentType, readonly string[]>;

const positiveInt = z.number().int().positive();
const share = z.number().min(0).max(1);

// Parameters per type. Every key is optional and falls back to the catalogue profile's default.
export const ComponentParams = {
  client: z.object({}).strict(),
  load_balancer: z.object({ instances: positiveInt.optional() }).strict(),
  app_server: z
    .object({
      instances: positiveInt.optional(), // separate servers behind a load balancer, each with its own queue
      concurrency: positiveInt.optional(), // workers per instance sharing that instance's queue (M/M/c)
      serviceMs: z.number().positive().optional(), // mean service time override
      maxQueue: positiveInt.optional(), // per instance; arrivals beyond it fail (error). Default unbounded
    })
    .strict(),
  cache: z
    .object({
      instances: positiveInt.optional(),
      hitRate: share.optional(), // downstream edges are taken only on a miss
      serviceMs: z.number().positive().optional(),
      // Labs (GH-86): the entries a real cache run holds. Absent, hitRate works as before; a measured
      // rate is written to hitRate only when the learner chooses "Use measured". Graph params are
      // numbers, so the eviction policy lives in the lab's own state, not the design.
      capacityKeys: z.number().int().min(1).max(1_000_000).optional(),
    })
    .strict(),
  database: z
    .object({
      replicas: positiveInt.optional(), // reads spread over replicas (leader included)
      shards: positiveInt.optional(), // all load spread over shards
      concurrency: positiveInt.optional(),
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
  queue: z
    .object({
      partitions: positiveInt.optional(),
      consumers: positiveInt.optional(), // workers draining the queue into its downstream edges
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
  llm_call: z
    .object({
      inputTokens: positiveInt.optional(),
      outputTokens: positiveInt.optional(),
      concurrency: positiveInt.optional(), // provider rate limit expressed as parallel calls
      serviceMs: z.number().positive().optional(), // overrides ttft + tokens / speed
    })
    .strict(),
  // An edge cache in front of an origin: a hit answers at the edge, a miss takes the next arrows.
  cdn: z
    .object({
      hitRate: share.optional(),
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
  // Blob storage: per-request latency, a per-GB monthly price, throughput that is effectively unlimited.
  object_store: z
    .object({
      storedGb: z.number().nonnegative().optional(), // priced per GB a month
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
  // An inverted index: query time on reads, indexing work on writes; new documents become searchable
  // only after the refresh interval (reported, not added to the write's latency).
  search_index: z
    .object({
      shards: positiveInt.optional(),
      concurrency: positiveInt.optional(),
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
  // Auth, routing and rate checks at the edge: a small service time and a per-request price.
  api_gateway: z
    .object({
      instances: positiveInt.optional(),
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
  // A pool of queue consumers: like an app server, but fed by a queue's arrows.
  worker: z
    .object({
      instances: positiveInt.optional(),
      concurrency: positiveInt.optional(),
      serviceMs: z.number().positive().optional(),
      maxQueue: positiveInt.optional(),
    })
    .strict(),
  // Rejects requests above a rate: they fail as errors (HTTP 429), so overload shows as errors, not
  // latency. Requests under the limit pass on to the next arrows. Every request is checked, and a refused
  // one takes as long to check as any other, so a big enough flood fills the limiter too: more instances
  // make room. They share one count, so the limit stays the same.
  rate_limiter: z
    .object({
      instances: positiveInt.optional(),
      rps: z.number().positive().optional(), // the limit, requests a second: for each client where an operation says how many it has, else in all
      serviceMs: z.number().positive().optional(),
    })
    .strict(),
} as const satisfies Record<ComponentType, z.ZodType>;

export const PROTOCOLS = ["inproc", "http1_json", "grpc"] as const;
export const Protocol = z.enum(PROTOCOLS);
export type Protocol = z.infer<typeof Protocol>;
// "inproc" costs nothing on the wire: tests and in-process calls use it.
