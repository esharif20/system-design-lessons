// GH-118's comparison with real machines: scripts/calibrate writes docs/accuracy.json, and the
// accuracy page shows it. Until that file exists the page says the comparison has not been made.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

export const Measured = z.object({
  measuredOn: z.string(), // "12 December 2026"
  machine: z.string(), // what it ran on, in plain words
  rows: z
    .array(z.object({
      // "service": one operation on an idle server. "queueing": one box under a rising load.
      // "rate": the most one part of it takes in a second.
      part: z.enum(["service", "queueing", "rate"]),
      component: z.string(), // "Redis"
      profile: z.string().optional(), // the catalogue profile a service time belongs to: "cache/redis"
      metric: z.string(), // "GET", "point reads at 8,000 a second, p99"
      unit: z.string(), // "ms"
      simulated: z.number(),
      range: z.object({ low: z.number(), high: z.number() }).optional(), // the catalogue's, for a service time
      measured: z.number().positive(),
    }))
    .min(1),
});
export type Measured = z.infer<typeof Measured>;

// Profiles that cannot be measured on our own machine, and so stay on published figures. A stand-in
// such as LocalStack would not do: its latency is not the real service's.
export const PUBLISHED_ONLY: Record<string, string> = {
  "load_balancer/aws_alb": "a cloud service",
  "api_gateway/aws_api_gateway": "a cloud service",
  "queue/sqs": "a cloud service",
  "cdn/cloudfront": "a cloud service",
  "cdn/cloudflare": "a cloud service",
  "object_store/s3": "a cloud service",
  "object_store/gcs": "a cloud service",
  "llm_call/claude_haiku": "a paid model",
  "llm_call/claude_sonnet": "a paid model",
  "llm_call/gemini_flash_lite": "a paid model",
  "search_index/elasticsearch": "OpenSearch, which shares its engine, stands in the measurements",
};

// Whether a profile's service time has been measured. A worker runs the same program as an app server.
export const isMeasured = (m: Measured | null, p: { type: string; id: string }): boolean =>
  !!m?.rows.some((r) => r.part === "service" && r.profile === `${p.type === "worker" ? "app_server" : p.type}/${p.id}`);

export function loadMeasured(file = path.join(process.cwd(), "docs", "accuracy.json")): Measured | null {
  return existsSync(file) ? Measured.parse(JSON.parse(readFileSync(file, "utf8"))) : null;
}
