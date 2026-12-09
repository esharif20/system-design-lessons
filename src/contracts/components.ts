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
] as const;
export const ComponentType = z.enum(COMPONENT_TYPES);
export type ComponentType = z.infer<typeof ComponentType>;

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
} as const satisfies Record<ComponentType, z.ZodType>;

export const PROTOCOLS = ["inproc", "http1_json", "grpc"] as const;
export const Protocol = z.enum(PROTOCOLS);
export type Protocol = z.infer<typeof Protocol>;
// "inproc" costs nothing on the wire: tests and in-process calls use it.
