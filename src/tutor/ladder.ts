// The hint ladder's rules, in code so the model never decides them (GH-67, ai-tutoring.md rec. 1).
import { TUTOR_LIMITS } from "@/src/contracts";

export type Rung = 1 | 2 | 3 | 4 | 5;

// The highest rung open now: one per run of the design this attempt, plus one per two minutes spent
// on it, at most 4. Rung 5 is never earned this way; it takes an explicit "show me".
export function ceilingFor(runs: number, startedAt: Date, now: Date): number {
  const minutes = Math.max(0, (now.getTime() - startedAt.getTime()) / 60_000);
  return Math.min(TUTOR_LIMITS.maxCeiling, runs + Math.floor(minutes / TUTOR_LIMITS.minutesPerRung));
}

// The rung for the next hint: one above the last one given, held at the ceiling; "show me" reveals.
// Null when nothing is open yet (no run and under two minutes).
export function nextRung(hintsGiven: number, ceiling: number, showMe: boolean): Rung | null {
  if (showMe) return 5;
  if (ceiling < 1) return null;
  return Math.min(hintsGiven + 1, ceiling) as Rung;
}
