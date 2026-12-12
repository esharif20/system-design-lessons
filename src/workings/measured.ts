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
      part: z.enum(["service", "queueing"]),
      component: z.string(), // "Redis"
      metric: z.string(), // "GET", "point reads at 8,000 a second, p99"
      unit: z.string(), // "ms"
      simulated: z.number(),
      range: z.object({ low: z.number(), high: z.number() }).optional(), // the catalogue's, for a service time
      measured: z.number().positive(),
    }))
    .min(1),
});
export type Measured = z.infer<typeof Measured>;

export function loadMeasured(file = path.join(process.cwd(), "docs", "accuracy.json")): Measured | null {
  return existsSync(file) ? Measured.parse(JSON.parse(readFileSync(file, "utf8"))) : null;
}
