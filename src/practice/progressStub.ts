// Stand-ins for GH-63's recordAttempt (@/src/progress/client) and variantValues
// (@/src/progress/today), with the same signatures, until PR #92 lands src/progress.
import type { ParamSpec, PatternId } from "@/src/contracts/problem";
import { mulberry32 } from "@/src/sim/rng";

export type AttemptInput = { id: string; itemKind: "problem" | "capstone"; itemId: string; patternIds: PatternId[]; seed: number; passed: boolean; ms: number; createdAt: string };

// Stub: GH-63's client stores and syncs these; here they are dropped.
export async function recordAttempt(a: Omit<AttemptInput, "id" | "createdAt">): Promise<void> {
  void a;
}

// Same as GH-63's: seed 0 is the problem as written; any other seed draws each param in [min, max].
export function variantValues(params: Record<string, ParamSpec>, seed: number): Record<string, number> {
  if (!seed) return {};
  const rand = mulberry32(seed);
  return Object.fromEntries(
    Object.entries(params).map(([k, s]) => {
      const raw = s.min + rand() * (s.max - s.min);
      const whole = Number.isInteger(s.min) && Number.isInteger(s.max);
      return [k, whole ? Math.round(raw) : Math.round(raw * 100) / 100];
    }),
  );
}

