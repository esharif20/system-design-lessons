// Feedback on a learner's design for one problem (breadth.md section 3.3, steps 3 and 4): run it on
// each test case, classify it, run its approach's probes on the learner's own graph, then fill the
// approach's feedback templates with the numbers. Pure given the simulator passed in; it runs in the
// browser Worker or in Node, and costs no model calls.
import type { ComponentType, DesignGraph, Probe, Problem, SimEngine, SimResult, Tag, TestCase } from "@/src/contracts";
import { applyProbe, missingTargets } from "@/src/sim/probe";
import { classify, holds, type Match } from "./classify";
import { variant, type ParamValues } from "./variant";

// One seeded run of about this many requests per test case and per probe: deterministic, and quick
// enough to run every probe after a submit. Monte Carlo stays for the reveal screen.
export const RUN_REQUESTS = 5000;

export type Sim = Pick<SimEngine, "simulate">;
export type Values = Record<string, string | number>;

const ms = (x: number) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
const pct = (x: number) => Math.round(x * 1000) / 10;

// The numbers a template can quote, under `prefix` ("" for the main test case, "<test case id>." for
// the others, "<probe id>." for a probe):
//   p99            worst operation's p99, ms        p99.<op>   one operation's p99, ms
//   errorPct       worst operation's error rate, %  bottleneck the busiest node's component type
//   bottleneckPct  its utilisation, %               lagP99     queue lag p99, ms (designs with a queue)
//   costUsd        monthly cost estimate, dollars
export function resultValues(graph: DesignGraph, r: SimResult, prefix = ""): Values {
  const out: Values = {};
  const ops = Object.entries(r.ops);
  if (ops.length) {
    out[`${prefix}p99`] = ms(Math.max(...ops.map(([, o]) => o.p99Ms)));
    out[`${prefix}errorPct`] = pct(Math.max(...ops.map(([, o]) => o.errorRate)));
  }
  for (const [name, o] of ops) out[`${prefix}p99.${name}`] = ms(o.p99Ms);
  const top = r.nodes.find((n) => n.bottleneck);
  const type = top && graph.nodes.find((n) => n.id === top.id)?.type;
  if (top && type) {
    out[`${prefix}bottleneck`] = type.replaceAll("_", " ");
    out[`${prefix}bottleneckPct`] = Math.round(top.utilisation * 100);
  }
  if (r.queueLagMs) out[`${prefix}lagP99`] = ms(r.queueLagMs.p99Ms);
  out[`${prefix}costUsd`] = Math.round(r.monthlyCostUsd);
  return out;
}

// `%{name}` placeholders; a name with no value is reported, never printed as "undefined".
export function renderTemplate(md: string, values: Values): { md: string; missing: string[] } {
  const missing: string[] = [];
  const out = md.replace(/%\{([A-Za-z0-9_.-]+)\}/g, (whole, name: string) => {
    if (values[name] === undefined) {
      missing.push(name);
      return whole;
    }
    return String(values[name]);
  });
  return { md: out, missing };
}

// A patch holds a param at one value for the whole run. That is a steady state, not the timed change
// it stands for (a cache warming up, say), and the learner is told so.
export function probeApproximation(probe: Probe): string | undefined {
  if (!probe.patch.length) return undefined;
  const held = probe.patch.flatMap((p) => Object.entries(p.params).map(([k, v]) => `${p.nodeType.replaceAll("_", " ")} ${k} at ${v}`));
  return `Approximation: this holds ${held.join(", ")} for the whole run, a steady state rather than a change over time.`;
}

// One note however many runs were shortened: the window differs per test case, the point does not.
export const SCALED_NOTE = `Each run simulated about ${RUN_REQUESTS.toLocaleString("en-GB")} requests, a shorter window than the full test; bursts and failures were scaled with it.`;

export const run = (sim: Sim, graph: DesignGraph, tc: TestCase, seed?: number) => sim.simulate(graph, tc, { maxRequests: RUN_REQUESTS, ...(seed === undefined ? {} : { seed }) });

export type ProbeRun = {
  id: string;
  label: string;
  lessonMd: string;
  approximation?: string;
  skipped?: ComponentType[]; // the design lacks these targets, so the probe did not run
  result?: SimResult;
  passed?: boolean; // every invariant held
};

export type ProblemFeedback = {
  match: Match;
  title?: string;
  tags: Tag[]; // design tags plus probe-passes:<id> and probe-fails:<id>
  results: SimResult[]; // one per test case, in the problem's order
  passed: boolean; // every invariant of every test case held
  probes: ProbeRun[];
  lines: { type: "essential" | "actionable" | "note"; md: string }[];
  tradeoffsMd?: string; // the matched approach's
  whyMd?: string; // the matched wrong design's
  notes: string[]; // honest labels: approximations and shortened runs
  values: Values;
};

export function problemFeedback(sim: Sim, problem: Problem, graph: DesignGraph, opts: { values?: ParamValues; seed?: number } = {}): ProblemFeedback {
  const v = variant(problem, opts.values);
  const results = v.testCases.map((tc) => run(sim, graph, tc, opts.seed));
  const { tags, match } = classify({ ...problem, start: v.start }, graph, results);
  const values: Values = { ...v.values, ...resultValues(graph, results[0]) };
  results.forEach((r, i) => Object.assign(values, resultValues(graph, r, `${v.testCases[i].id}.`)));
  const notes = new Set<string>();
  const passed = results.every((r) => r.invariants.every((i) => i.pass));

  const approach = match.kind === "approach" ? problem.approaches.find((a) => a.id === match.id) : undefined;
  const wrong = match.kind === "wrong" ? problem.wrong.find((w) => w.id === match.id) : undefined;
  const probes: ProbeRun[] = (approach?.probes ?? []).map((probe) => {
    const base = { id: probe.id, label: probe.label, lessonMd: probe.lessonMd, approximation: probeApproximation(probe) };
    const skipped = missingTargets(graph, probe);
    if (skipped.length) return { ...base, skipped };
    const p = applyProbe(graph, v.testCases[0], probe);
    const result = run(sim, p.graph, p.testCase, opts.seed);
    Object.assign(values, resultValues(p.graph, result, `${probe.id}.`));
    if (base.approximation) notes.add(base.approximation);
    return { ...base, result, passed: result.invariants.every((i) => i.pass) };
  });
  if ([...results, ...probes.flatMap((x) => (x.result ? [x.result] : []))].some((r) => r.scaledDurationS !== undefined)) notes.add(SCALED_NOTE);
  const allTags = [...tags, ...probes.filter((p) => p.result).map((p) => `${p.passed ? "probe-passes" : "probe-fails"}:${p.id}`)].sort();
  const tagSet = new Set(allTags);

  const lines: ProblemFeedback["lines"] = [];
  for (const f of approach?.feedback ?? []) {
    if (!holds(tagSet, { matches: f.when.all, unless: f.when.none })) continue;
    const r = renderTemplate(f.md, values);
    if (!r.missing.length) lines.push({ type: f.type, md: r.md }); // a line short of a number is dropped
  }
  return {
    match,
    title: approach?.title ?? wrong?.title,
    tags: allTags,
    results,
    passed,
    probes,
    lines,
    tradeoffsMd: approach?.tradeoffsMd,
    whyMd: wrong ? renderTemplate(wrong.whyMd, values).md : undefined,
    notes: [...notes],
    values,
  };
}
