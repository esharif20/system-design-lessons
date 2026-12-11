// GH-103: the call ledger. A call is a claim the learner commits to before a run; each is kept with
// what the simulator found and a score, so progress reads as "how good your calls are". It lives in
// the browser (no schema change) and everything here is pure: the caller passes the store.
import { z } from "zod";

export const CALL_KINDS = ["breaking_point", "first_to_fail", "smallest_fix"] as const;
export type CallKind = (typeof CALL_KINDS)[number];

const value = z.union([z.number(), z.string()]);
const CallSchema = z.object({
  id: z.string(),
  kind: z.enum(CALL_KINDS),
  problemId: z.string(),
  variant: z.number(),
  seed: z.number(),
  predicted: value, // smallest_fix: the changes the learner made
  actual: value, // smallest_fix: the changes the reference fix needs
  score: z.number().min(0).max(1),
  at: z.string(), // ISO time
});
export type Call = z.infer<typeof CallSchema>;
type Store = Pick<Storage, "getItem" | "setItem">;

export const CALLS_KEY = "sdm:calls";
export const MAX_CALLS = 500;

// log2(predicted / actual): 1 is a call twice too high, -1 half. Null where the ratio means nothing.
function doublings(predicted: number | string, actual: number | string): number | null {
  const r = Number(predicted) / Number(actual);
  return Number.isFinite(r) && r > 0 ? Math.log2(r) : null;
}

export function scoreCall(kind: CallKind, predicted: number | string, actual: number | string): number {
  switch (kind) {
    case "breaking_point": {
      const d = doublings(predicted, actual);
      return d === null ? 0 : 1 - Math.min(1, Math.abs(d));
    }
    case "first_to_fail":
      return predicted === actual ? 1 : 0;
    case "smallest_fix": {
      const [mine, reference] = [Number(predicted), Number(actual)];
      if (!Number.isFinite(mine) || !Number.isFinite(reference) || mine < 0) return 0;
      // No counted change needed: nothing can be smaller.
      return mine === 0 ? 1 : Math.min(1, reference / mine);
    }
  }
}

export type Calibration = { n: number; meanScore: number; bias: number | null };
// bias: the mean log2(predicted / actual) over breaking-point calls; above 0 is an overestimate.
export function calibration(calls: readonly Call[]): Calibration {
  const ds = calls.filter((c) => c.kind === "breaking_point").map((c) => doublings(c.predicted, c.actual)).filter((d) => d !== null);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return { n: calls.length, meanScore: calls.length ? mean(calls.map((c) => c.score)) : 0, bias: ds.length ? mean(ds) : null };
}

export function biasLine(bias: number | null): string | null {
  if (bias === null) return null;
  const pct = Math.round(Math.abs(2 ** bias - 1) * 100);
  if (pct < 5) return "Your capacity calls are close to the mark";
  return `You ${bias > 0 ? "overestimate" : "underestimate"} capacity by about ${pct}%`;
}

// Entries that do not parse are dropped one by one, so a single bad entry never loses the rest.
export function readCalls(store: Store): Call[] {
  try {
    const v: unknown = JSON.parse(store.getItem(CALLS_KEY) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v.flatMap((x) => {
      const p = CallSchema.safeParse(x);
      return p.success ? [p.data] : [];
    });
  } catch {
    return [];
  }
}

// Oldest first, so the cap drops from the front.
export function recordCalls(store: Store, added: readonly Call[]): Call[] {
  const next = [...readCalls(store), ...added].slice(-MAX_CALLS);
  try {
    store.setItem(CALLS_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked store only loses the ledger.
  }
  return next;
}
