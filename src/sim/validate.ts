// Runtime check that a result matches the SimResult contract and is plain JSON (finite numbers only,
// so it survives the Worker boundary and the reviewer's tool call unchanged).
import { z } from "zod";
import type { SimResult } from "@/src/contracts";

const num = z.number().finite();
const band = z.object({ p5: num, p50: num, p95: num });
const op = z.object({
  count: z.number().int().nonnegative(),
  meanMs: num.nonnegative(),
  p50Ms: num.nonnegative(),
  p95Ms: num.nonnegative(),
  p99Ms: num.nonnegative(),
  throughputRps: num.nonnegative(),
  errorRate: num.min(0).max(1),
  histogram: z
    .object({ binEdgesMs: z.array(num), counts: z.array(z.number().int().nonnegative()) })
    .refine((h) => h.counts.length === h.binEdgesMs.length - 1, "counts.length must be binEdgesMs.length - 1"),
});

export const SimResultSchema = z.object({
  version: z.literal(1),
  method: z.enum(["analytical", "des", "monte_carlo"]),
  graphHash: z.string(),
  testCaseId: z.string(),
  seed: z.number().int().nonnegative(),
  ops: z.record(z.string(), op),
  nodes: z.array(z.object({ id: z.string(), utilisation: num.nonnegative(), throughputRps: num.nonnegative(), bottleneck: z.boolean() })),
  monthlyCostUsd: num.nonnegative(),
  queueLagMs: z.object({ p50Ms: num, p99Ms: num }).optional(),
  opLagMs: z.record(z.string(), z.object({ p50Ms: num, p99Ms: num })).optional(),
  invariants: z.array(z.object({ id: z.string(), pass: z.boolean(), actual: num, threshold: num, label: z.string() })),
  bands: z.record(z.string(), band).optional(),
  samples: z.record(z.string(), z.array(num)).optional(),
  scaledDurationS: num.positive().optional(),
  warnings: z.array(z.string()),
}).strict();

export function validateSimResult(r: unknown): SimResult {
  const parsed = SimResultSchema.parse(r);
  if (JSON.stringify(JSON.parse(JSON.stringify(r))) !== JSON.stringify(r)) throw new Error("result is not plain JSON");
  return parsed as SimResult;
}
