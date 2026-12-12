// The run bar's chips: each requirement of each test case, said before a run ("view p99 under
// 100 ms") and then marked pass or fail with the number the run got.
import { gbpMonth } from "@/src/contracts/money";
import type { Invariant, SimResult, TestCase } from "@/src/contracts";
import { grouped, ms, ratePct } from "@/src/scenario/runs";

export type Chip = { key: string; testCaseId: string; invariantId: string; kind: Invariant["kind"]; label: string };
export type ChipState = Chip & { status: "idle" | "pass" | "fail"; actual?: string };

function label(inv: Invariant): string {
  switch (inv.kind) {
    case "p99_below":
      return `${inv.op ? `${inv.op.replaceAll("_", " ")} ` : ""}p99 under ${ms(inv.ms)}`;
    case "error_rate_below":
      return `errors under ${ratePct(inv.max)}`;
    case "throughput_at_least":
      return `at least ${grouped(inv.rps)} requests a second`;
    case "monthly_cost_below":
      return `cost under ${gbpMonth(inv.usd)} a month`;
    case "queue_lag_below":
      return `${inv.op ? `${inv.op.replaceAll("_", " ")} ` : ""}queue lag p99 under ${ms(inv.ms)}`;
  }
}

function actual(inv: Invariant, value: number): string {
  switch (inv.kind) {
    case "p99_below":
      return ms(value);
    case "error_rate_below":
      return ratePct(value);
    case "throughput_at_least":
      return `${grouped(value)}/s`;
    case "monthly_cost_below":
      return gbpMonth(value);
    case "queue_lag_below":
      return ms(value);
  }
}

// Cost checks are listed only where the problem checks cost (`costed`): elsewhere every design costs
// the same nothing and the chip would say nothing.
export function requirementChips(testCases: readonly TestCase[], costed = true): Chip[] {
  return testCases.flatMap((tc) =>
    tc.invariants
      .filter((i) => costed || i.kind !== "monthly_cost_below")
      .map((i) => ({ key: `${tc.id}:${i.id}`, testCaseId: tc.id, invariantId: i.id, kind: i.kind, label: label(i) })),
  );
}

// A latency or throughput check on an operation where nothing was served has no number worth showing.
function unserved(inv: Invariant, r: SimResult): boolean {
  if (inv.kind !== "p99_below" && inv.kind !== "throughput_at_least") return false;
  const ops = inv.kind === "p99_below" && inv.op ? [r.ops[inv.op]] : Object.values(r.ops);
  return ops.some((o) => (o?.errorRate ?? 0) >= 1);
}

// `results` are one per test case, in the same order; without them every chip is idle.
export function chipStates(chips: readonly Chip[], testCases: readonly TestCase[], results?: readonly SimResult[] | null): ChipState[] {
  return chips.map((c) => {
    const i = testCases.findIndex((t) => t.id === c.testCaseId);
    const r = results?.[i];
    const got = r?.invariants.find((x) => x.id === c.invariantId);
    const inv = testCases[i]?.invariants.find((x) => x.id === c.invariantId);
    if (!r || !got || !inv) return { ...c, status: "idle" };
    if (unserved(inv, r)) return { ...c, status: "fail", actual: "nothing served" };
    return { ...c, status: got.pass ? "pass" : "fail", actual: actual(inv, got.actual) };
  });
}

// "2 of 3 met" for the phone's bottom bar, or "3 requirements" before a run.
export function chipSummary(states: readonly ChipState[]): string {
  const ran = states.filter((s) => s.status !== "idle");
  if (!ran.length) return `${states.length} requirement${states.length === 1 ? "" : "s"}`;
  return `${ran.filter((s) => s.status === "pass").length} of ${states.length} met`;
}

// A count-graded problem (GH-65) has one "test case", its counts: a chip per check.
export const COUNTS_CASE = "counts";
export function countChips(checks: readonly { id: string; label: string; max: number }[], results?: readonly { id: string; pass: boolean; actual: number }[] | null): ChipState[] {
  return checks.map((c) => {
    const base: Chip = { key: `${COUNTS_CASE}:${c.id}`, testCaseId: COUNTS_CASE, invariantId: c.id, kind: "throughput_at_least", label: `${c.label}: at most ${grouped(c.max)}` };
    const r = results?.find((x) => x.id === c.id);
    if (!r) return { ...base, status: "idle" };
    return { ...base, status: r.pass ? "pass" : "fail", actual: Number.isFinite(r.actual) ? grouped(r.actual) : "cannot answer" };
  });
}
