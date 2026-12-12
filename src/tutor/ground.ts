// What the tutor may say, worked out before any model call: the learner's own feedback (tags, results,
// probe numbers) for simulator problems, counts and checks for count problems, the matched and best
// approaches, and the facts the leak checker allows. Pure given the simulator.
import { usdToGbp } from "@/src/contracts/money";
import { type ComponentType, type DesignGraph, type Problem, type SimEngine } from "@/src/contracts";
import { problemFeedback, type ProblemFeedback } from "@/src/problems/feedback";
import { modelFeedback, type ModelFeedback } from "@/src/problems/model";
import type { ParamValues } from "@/src/problems/variant";
import { wordNumbers } from "./leak";

export type Ground = {
  problem: Problem;
  kind: "sim" | "model";
  matched: { kind: "approach" | "wrong" | "other"; id: string; title?: string };
  best: Problem["approaches"][number];
  passed: boolean;
  failing: string[]; // "test case: invariant label (actual against threshold)" or a check's label
  summary: string[]; // one line per fact the prompt may use
  numbers: number[]; // every number the reply may quote
  missing: string[]; // words for things the best approach has and the learner's design lacks
  referenceLists: string[][]; // each reference design's parts, by label or type, which a hint below rung 5 must not list
  learnerWords: string[]; // the same words for the learner's own parts
  bottleneck?: string; // the busiest part's label or type on the main test case
  feedback: { lines: { type: "essential" | "actionable" | "note"; md: string }[]; values: Record<string, string | number> };
};

// The words that name each part, the "-ing" forms listed rather than guessed from suffix rules (GH-67
// review: "load balancing" is not "load balancer" plus a suffix).
export const TYPE_WORDS: Record<ComponentType, string[]> = {
  client: ["client"],
  load_balancer: ["load balancer", "load balancing", "balancer"],
  app_server: ["app server", "application server"],
  cache: ["cache", "caching"],
  database: ["database"],
  queue: ["queue", "queueing", "queuing"],
  llm_call: ["model call", "llm"],
  cdn: ["cdn"],
  object_store: ["object store"],
  search_index: ["search index"],
  api_gateway: ["api gateway", "gateway"],
  worker: ["worker", "background job"],
  rate_limiter: ["rate limiter", "rate limiting", "limiter", "throttling"],
};
const STORE_WORDS = { relational: ["relational", "sql table", "tables"], document: ["document"], graph: ["graph database", "property graph"] } as const;

// Digits and written-out numbers ("nine in ten"), both of which a hint may repeat.
const numbersIn = (text: string) => [...[...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))), ...wordNumbers(text).map((w) => w.value)].filter(Number.isFinite);
const bestOf = (p: Problem) => [...p.approaches].sort((a, b) => b.rank - a.rank)[0];

function common(problem: Problem) {
  const fromText = [problem.briefMd, ...problem.testCases.map((t) => t.label), ...problem.checks.map((c) => c.label)].flatMap(numbersIn);
  const thresholds = problem.testCases.flatMap((t) =>
    t.invariants.flatMap((i) => (i.kind === "p99_below" ? [i.ms] : i.kind === "error_rate_below" ? [i.max, i.max * 100] : i.kind === "throughput_at_least" ? [i.rps] : i.kind === "queue_lag_below" ? [i.ms] : [i.usd, Math.round(usdToGbp(i.usd))])),
  );
  return [...fromText, ...thresholds, ...problem.checks.map((c) => c.max), ...Object.values(problem.params).map((s) => s.default)];
}

export function groundSim(sim: Pick<SimEngine, "simulate">, problem: Problem, graph: DesignGraph, values?: ParamValues): Ground & { feedback: ProblemFeedback } {
  const f = problemFeedback(sim, problem, graph, { values });
  const best = bestOf(problem);
  const learnerTypes = new Set(graph.nodes.map((n) => n.type));
  const bestTypes = [...new Set(best.graph!.nodes.map((n) => n.type))];
  const failing = f.results.flatMap((r) => r.invariants.filter((i) => !i.pass).map((i) => `${r.testCaseId}: ${i.label} (${round(i.actual)} against ${round(i.threshold)})`));
  const summary = [
    `Design passes every check: ${f.passed ? "yes" : "no"}.`,
    ...failing.map((x) => `Fails ${x}.`),
    `Tags: ${f.tags.join(", ")}.`,
    ...Object.entries(f.values).map(([k, v]) => `${k} = ${v}`),
    ...f.probes.filter((p) => p.result).map((p) => `Probe "${p.label}": ${p.passed ? "held" : "broke a check"}.`),
  ];
  return {
    problem,
    kind: "sim",
    matched: { ...f.match, title: f.title },
    best,
    passed: f.passed,
    failing,
    summary,
    numbers: [...common(problem), ...Object.values(f.values).filter((v): v is number => typeof v === "number"), ...f.results.flatMap((r) => r.invariants.flatMap((i) => [i.actual, i.threshold])), ...graph.nodes.flatMap((n) => Object.values(n.params))],
    missing: bestTypes.filter((t) => !learnerTypes.has(t)).flatMap((t) => TYPE_WORDS[t]),
    referenceLists: [...problem.approaches, ...problem.wrong].map((d) => partWords(d.graph!)),
    learnerWords: partWords(graph),
    bottleneck: busiest(graph, f.results[0]),
    feedback: f,
  };
}

export function groundModel(problem: Problem, model: unknown): Ground & { feedback: ModelFeedback } {
  const f = modelFeedback(problem, model);
  const best = bestOf(problem);
  const have = new Set((f.error ? [] : (model as { stores: { kind: keyof typeof STORE_WORDS }[] }).stores).map((s) => s.kind));
  const failing = f.checks.filter((c) => !c.pass).map((c) => `${c.label} (${Number.isFinite(c.actual) ? round(c.actual) : "cannot answer"} against at most ${c.max})`);
  return {
    problem,
    kind: "model",
    matched: { ...f.match, title: f.title },
    best,
    passed: f.passed,
    failing,
    summary: [`Model passes every check: ${f.passed ? "yes" : "no"}.`, ...failing.map((x) => `Fails ${x}.`), ...f.gaps.map((g) => `Gap: ${g}.`), `Tags: ${f.tags.join(", ")}.`, ...Object.entries(f.values).map(([k, v]) => `${k} = ${v}`)],
    numbers: [...common(problem), ...Object.values(f.values).filter((v): v is number => typeof v === "number"), ...(problem.domain?.entities.map((e) => e.count) ?? []), ...(problem.domain?.relationships.map((r) => r.per) ?? []), ...(problem.workload?.map((o) => o.perSecond) ?? [])],
    missing: [...new Set(best.model!.stores.map((s) => s.kind))].filter((k) => !have.has(k)).flatMap((k) => STORE_WORDS[k]),
    referenceLists: [],
    learnerWords: [],
    feedback: f,
  };
}

// A part by its label when it has one, else by the first word for its type.
const partWords = (g: DesignGraph) => g.nodes.filter((n) => n.type !== "client").flatMap((n) => [TYPE_WORDS[n.type][0], ...(n.label ? [n.label.toLowerCase()] : [])]);
function busiest(g: DesignGraph, r: ProblemFeedback["results"][number] | undefined) {
  const top = r?.nodes.reduce<(typeof r.nodes)[number] | null>((m, n) => (!m || n.utilisation > m.utilisation ? n : m), null);
  const node = top && g.nodes.find((n) => n.id === top.id);
  return node ? (node.label ?? TYPE_WORDS[node.type][0]) : undefined;
}

const round = (x: number) => (Math.abs(x) >= 10 ? Math.round(x) : Math.round(x * 1000) / 1000);
