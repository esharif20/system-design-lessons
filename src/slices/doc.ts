// GH-93 build mode: the design doc pinned beside the board. Build mode is the open-book half of a
// slice, so the doc holds every fact the level asks for (interview mode makes you ask) and the checks
// are listed before the first run.
import { type FactTag, type Invariant, type Level, type ScenarioHidden, type ScenarioPublic, type TestCase } from "@/src/contracts";
import { gbpMonth } from "./format";

export type DocFact = { id: string; tag: FactTag; text: string };
export type DocCheck = { caseId: string; caseLabel: string; checks: string[] };
export type BuildDoc = {
  id: string;
  title: string;
  product: string;
  slice: string;
  level: Level;
  openerMd: string;
  contextMd: string;
  useCases: string[];
  facts: DocFact[];
  scaleNoteMd: string;
  budgetUsd: number;
  cases: TestCase[]; // the checks the run holds the board to, budget included
  checks: DocCheck[];
  pairs: { a: string; b: string }[];
  sources: { label: string; url: string }[];
};

const TAG_ORDER: FactTag[] = ["functional", "nfr", "scale", "constraint"];
export const TAG_LABEL: Record<FactTag, string> = { functional: "What it does", nfr: "How well", scale: "How much", constraint: "Limits" };

// One check in words, as the run bar will report it.
export function checkLine(i: Invariant): string {
  switch (i.kind) {
    case "p99_below":
      return `${i.op ? opLabel(i.op) : "Every operation"}: p99 under ${i.ms} ms`;
    case "error_rate_below":
      return `Errors under ${+(i.max * 100).toFixed(2)}%`;
    case "throughput_at_least":
      return `At least ${i.rps.toLocaleString("en-GB")} requests a second served`;
    case "monthly_cost_below":
      return `Costs under ${gbpMonth(i.usd)} a month`;
    case "queue_lag_below":
      return `${i.op ? `${opLabel(i.op)}: queue` : "Queue"} lag p99 under ${i.ms} ms`;
  }
}
export const opLabel = (op: string) => {
  const t = op.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// Build mode always has a budget: the level's own, or else the staff level's, the slice's tightest.
export function buildBudget(s: ScenarioPublic, level: Level): number {
  const cap = s.levels?.[level].costCapUsd ?? s.levels?.staff.costCapUsd;
  if (cap === undefined) throw new Error(`${s.id} has no budget for build mode`);
  return cap;
}
export function buildCases(s: ScenarioPublic, budgetUsd: number): TestCase[] {
  return s.testCases.map((tc) =>
    tc.invariants.some((i) => i.kind === "monthly_cost_below") ? tc : { ...tc, invariants: [...tc.invariants, { id: "budget", kind: "monthly_cost_below" as const, usd: budgetUsd }] },
  );
}

export function buildDoc(s: ScenarioPublic, h: ScenarioHidden): BuildDoc {
  if (!s.product || !s.slice || !s.level || !s.levels || !s.simScale) throw new Error(`${s.id} is not a slice at a level`);
  const budgetUsd = buildBudget(s, s.level);
  const cases = buildCases(s, budgetUsd);
  const facts = [...h.facts].sort((a, b) => TAG_ORDER.indexOf(a.tag) - TAG_ORDER.indexOf(b.tag)).map((f) => ({ id: f.id, tag: f.tag, text: f.answer }));
  return {
    id: s.id,
    title: s.title,
    product: s.product.title,
    slice: s.slice.title,
    level: s.level,
    openerMd: s.briefMd,
    contextMd: s.contextMd,
    useCases: s.levels[s.level].useCases,
    facts,
    scaleNoteMd: s.simScale.noteMd,
    budgetUsd,
    cases,
    checks: cases.map((tc) => ({ caseId: tc.id, caseLabel: tc.label, checks: tc.invariants.map(checkLine) })),
    pairs: s.pairs.map((p) => ({ a: p.a.title, b: p.b.title })),
    sources: s.sources,
  };
}
