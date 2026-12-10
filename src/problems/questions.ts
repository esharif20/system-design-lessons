// The two formats without a board answer: "predict the p99" and "spot the failure". Both run the
// problem's start design; the learner's answer is checked against the run, never against a stored
// number alone. Pure given the simulator.
import type { Problem, SimResult } from "@/src/contracts";
import { checkClaim } from "./claims";
import { probeApproximation, renderTemplate, resultValues, run, type Sim, type Values } from "./feedback";
import { variant, type ParamValues } from "./variant";

export type PredictRow = { testCase: string; label: string; guess?: number; actual: number; band: { low: number; high: number }; inBand: boolean; meanMs: number };

// The learner's p99 guesses by test case id, against the simulated p99 and the authored band. The mean
// is returned beside it: the gap between the two is the lesson.
export function predictResult(sim: Sim, problem: Problem, guesses: Record<string, number>, opts: { values?: ParamValues; seed?: number } = {}): { rows: PredictRow[]; results: SimResult[] } {
  if (!problem.predict || !problem.start) throw new Error(`${problem.id} is not a predict problem`);
  const { testCases, start } = variant(problem, opts.values);
  const op = problem.predict.op;
  const results: SimResult[] = [];
  const rows = problem.predict.bands.map((b) => {
    const tc = testCases.find((t) => t.id === b.testCase)!;
    const r = run(sim, start!, tc, opts.seed);
    results.push(r);
    const o = op ? r.ops[op] : Object.values(r.ops).reduce((a, x) => (x.p99Ms > a.p99Ms ? x : a));
    const guess = guesses[b.testCase];
    return { testCase: tc.id, label: tc.label, guess, actual: o.p99Ms, band: { low: b.low, high: b.high }, inBand: guess !== undefined && guess >= b.low && guess <= b.high, meanMs: o.meanMs };
  });
  return { rows, results };
}

export type SpotOption = { id: string; label: string; holds: boolean; whyMd: string };

// Grades a spot-the-failure choice. Every option is run, so each explanation quotes real numbers.
export function spotResult(sim: Sim, problem: Problem, choice: string, opts: { seed?: number } = {}): { correct: boolean; answer: string; options: SpotOption[]; values: Values; notes: string[] } {
  const spot = problem.spot;
  if (!spot || !problem.start) throw new Error(`${problem.id} has no spot question`);
  const start = problem.start;
  const values: Values = {};
  problem.testCases.forEach((tc, i) => {
    const r = run(sim, start, tc, opts.seed);
    Object.assign(values, resultValues(start, r, `${tc.id}.`), i === 0 ? resultValues(start, r) : {});
  });
  const checked = spot.options.map((o) => {
    const { verdict, result } = checkClaim(sim, start, problem.testCases, o.claim, { seed: opts.seed, probes: spot.probes });
    if (o.claim.probe) Object.assign(values, resultValues(start, result, `${o.claim.probe}.`));
    return { o, holds: verdict === "holds" };
  });
  const options = checked.map(({ o, holds }) => ({ id: o.id, label: o.label, holds, whyMd: renderTemplate(o.whyMd, values).md }));
  const notes = [...new Set(spot.probes.flatMap((p) => probeApproximation(p) ?? []))];
  return { correct: choice === spot.answer, answer: spot.answer, options, values, notes };
}
