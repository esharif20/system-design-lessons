// What to practise today: the patterns due for review, then one on the weakest pattern the learner is
// ready for. Pure.
import { mulberry32 } from "@/src/sim/rng";
import type { ParamSpec } from "@/src/contracts/problem";
import { BKT } from "./mastery";
import type { MasteryMap } from "./types";

export const MAX_ITEMS = 5;
export const READY_AT = 0.6; // every prerequisite known at least this well

export type TodayPattern = { id: string; title: string; needs: string[] };
export type TodayProblem = { id: string; title: string; pattern: string };
export type TodayItem = { kind: "due" | "next"; patternId: string; patternTitle: string; problemId: string; title: string; seed: number; why: string };

const DAY = 86_400_000;
export function ago(then: string, now: Date): string {
  // Calendar days in the reader's own zone, so last night is "yesterday".
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(new Date(then))) / DAY);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

// The values a variant seed stands for. Seed 0 is the problem as written.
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

// `max` bounds the whole list; the Practice index passes Infinity to mark every pattern that is due.
export function pickToday(patterns: TodayPattern[], mastery: MasteryMap, problems: TodayProblem[], now: Date, max = MAX_ITEMS): TodayItem[] {
  const byPattern = new Map<string, TodayProblem[]>();
  for (const p of problems) byPattern.set(p.pattern, [...(byPattern.get(p.pattern) ?? []), p]);
  const known = (id: string) => mastery[id]?.pKnown ?? BKT.init;
  const item = (kind: TodayItem["kind"], pattern: TodayPattern, why: string): TodayItem => {
    // Each review moves on to the pattern's next problem and a new variant.
    const reps = mastery[pattern.id]?.fsrs.reps ?? 0;
    const list = byPattern.get(pattern.id)!;
    const problem = list[reps % list.length];
    return { kind, patternId: pattern.id, patternTitle: pattern.title, problemId: problem.id, title: problem.title, seed: reps, why };
  };
  const has = patterns.filter((p) => byPattern.has(p.id));

  // One per pattern, most overdue first, so reviews already mix patterns.
  const due = has
    .filter((p) => mastery[p.id] && Date.parse(mastery[p.id].dueAt) <= now.getTime())
    .sort((a, b) => mastery[a.id].dueAt.localeCompare(mastery[b.id].dueAt))
    .slice(0, max - 1);
  const taken = new Set(due.map((p) => p.id));

  // A prerequisite with no problems yet cannot be learned here, so it does not lock anything. One pass
  // from a standing start lands exactly on the line, hence the allowance for rounding.
  const ready = has
    .filter((p) => !taken.has(p.id) && p.needs.every((n) => !byPattern.has(n) || known(n) >= READY_AT - 1e-9))
    .sort((a, b) => known(a.id) - known(b.id));

  return [
    ...due.map((p) => item("due", p, `you last practised this ${ago(mastery[p.id].lastSeen, now)}`)),
    ...(ready[0] ? [item("next", ready[0], mastery[ready[0].id] ? "weakest pattern you're ready for" : "a new pattern you're ready for")] : []),
  ];
}
