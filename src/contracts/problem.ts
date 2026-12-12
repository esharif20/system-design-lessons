// Small problems (M9, design in .tsf/research/breadth.md sections 3.3 and 3.4). One JSON file per
// problem at content/problems/<pattern>/<id>.json. A problem lists the approaches it recognises (each
// a reference design with its trade-offs, expected outcomes, probes and feedback) and the common wrong
// designs, whose claims CI checks against the simulator (src/problems/problems.test.ts).
import { z } from "zod";
import { ComponentType } from "./components";
import { DesignGraph } from "./graph";
import { COUNT_METRICS, DataModel, Domain, domainGaps, PageRef, Probe, Work, Workload } from "./scenario";
import { TestCase } from "./sim";

export const PATTERN_IDS = ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9", "P10", "P11", "P12", "P13", "P14", "P15"] as const;
export const PatternId = z.enum(PATTERN_IDS);
export type PatternId = z.infer<typeof PatternId>;

// How a pattern's problems are graded: G by the simulator today, X once the simulator is extended
// (hot keys, replication lag, retries), N not by the simulator (data-model counts or a choice).
export const PatternGrading = z.enum(["G", "X", "N"]);

export const Pattern = z.object({
  id: PatternId,
  slug: z.string().regex(/^[a-z0-9-]+$/), // the content/problems/<slug>/ directory
  title: z.string().min(1),
  needs: z.array(PatternId), // prerequisites: ours, not any other site's
  chapters: z.array(z.number().int().positive()), // DDIA 1e chapters that cover it
  shape: z.string().min(1), // the usual problem format, e.g. "fix bottleneck"
  grading: PatternGrading,
});
export type Pattern = z.infer<typeof Pattern>;

export const Patterns = z.array(Pattern).superRefine((ps, ctx) => {
  const ids = new Set(ps.map((p) => p.id));
  if (ids.size !== ps.length) ctx.addIssue({ code: "custom", message: "pattern ids repeat" });
  if (new Set(ps.map((p) => p.slug)).size !== ps.length) ctx.addIssue({ code: "custom", message: "pattern slugs repeat" });
  ps.forEach((p, i) => {
    for (const n of p.needs) if (!ids.has(n) || n === p.id) ctx.addIssue({ code: "custom", path: [i, "needs"], message: `${p.id} needs unknown ${n}` });
  });
  // A prerequisite cycle would lock every pattern on it.
  const needs = new Map(ps.map((p) => [p.id, p.needs]));
  const seen = new Set<string>();
  const visit = (id: string, path: string[]): void => {
    if (path.includes(id)) return void ctx.addIssue({ code: "custom", message: `prerequisite cycle: ${[...path, id].join(" > ")}` });
    if (seen.has(id)) return;
    for (const n of needs.get(id as PatternId) ?? []) visit(n, [...path, id]);
    seen.add(id);
  };
  for (const p of ps) visit(p.id, []);
});

// A tag in the `category:thing` form, from the classifier (src/problems/classify.ts).
export const Tag = z.string().regex(/^[a-z0-9-]+:[a-z0-9_.:-]+$/, "a tag is category:thing");
export type Tag = z.infer<typeof Tag>;

// A design is recognised by tags: all of `matches` present and none of `unless`. More tags is more
// specific and is tried first.
const recognise = { matches: z.array(Tag).min(1), unless: z.array(Tag).default([]) };

// Problems graded by counts (grading "model", ADR 0009) have one pseudo test case: their checks, under
// this id, so expectations and claims name it like any other.
export const COUNTS_CASE = "counts";

// Problems graded in the Postgres lab (grading "lab", GH-86) have one pseudo test case too: their
// lab checks, under this id.
export const LAB_CASE = "lab";

// The LSM lab's counters a check can bar (GH-88): amplification, disk reads per get, compaction debt,
// SSTables and filter memory. All seeded counts.
export const LSM_METRICS = ["writeAmp", "readAmp", "absentReadAmp", "spaceAmp", "debtBytes", "runs", "bloomBytes"] as const;

// A pass bar for a lab problem. Postgres: what EXPLAIN (ANALYZE, BUFFERS) reports for the query (rows
// read, 8 kB pages touched, a plan step that must or must not appear). LSM: one counter at most `max`.
// Counts only, never times.
export const LabCheck = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    label: z.string().min(1),
    rowsReadMax: z.number().nonnegative().optional(),
    pagesMax: z.number().nonnegative().optional(),
    node: z.string().min(1).optional(), // e.g. "Index Only Scan": the plan must contain it
    notNode: z.string().min(1).optional(), // e.g. "Seq Scan": the plan must not contain it
    metric: z.enum(LSM_METRICS).optional(),
    max: z.number().nonnegative().optional(),
  })
  .refine((c) => c.rowsReadMax !== undefined || c.pagesMax !== undefined || c.node || c.notNode || (c.metric && c.max !== undefined), "a lab check needs a bar");
export type LabCheck = z.infer<typeof LabCheck>;

// An LSM lab engine setting (GH-88). Absent fields take the problem's start (lab.lsm.start).
export const LsmSettings = z
  .object({
    engine: z.enum(["lsm", "btree"]),
    compaction: z.enum(["tiered", "levelled"]),
    memtableKeys: z.number().int().min(1).max(100_000),
    bitsPerKey: z.number().min(0).max(32),
    fanout: z.number().int().min(2).max(16),
    compactionRate: z.number().positive().nullable(), // bytes compacted per byte written; null keeps up
    pageBytes: z.number().int().min(512).max(65_536),
  })
  .partial();
export type LsmSettings = z.infer<typeof LsmSettings>;

// A design in a lab problem. Postgres: the indexes (or materialised views) it builds, and the query it
// runs when it answers from a view. LSM: the engine settings it chooses.
export const LabDesign = z.object({ indexes: z.array(z.string().min(1)).default([]), query: z.string().min(1).optional(), lsm: LsmSettings.optional() });
export type LabDesign = z.infer<typeof LabDesign>;

// A pass bar on one operation's count, as the `code` of a scenario requirement: at most `max`.
export const CountCheck = z.object({ id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1), op: z.string(), metric: z.enum(COUNT_METRICS), max: z.number().nonnegative() });
export type CountCheck = z.infer<typeof CountCheck>;

// Outcomes on one test case, by invariant id (by check id on the counts case).
export const Expect = z.object({ testCase: z.string(), pass: z.array(z.string()).default([]), fail: z.array(z.string()).default([]) });

// A feedback line. `when` is a predicate over the design's tags, including probe tags
// (`probe-fails:<probe id>`, `probe-passes:<probe id>`). `%{name}` is filled from the numbers
// (src/problems/feedback.ts lists the names).
export const FeedbackLine = z.object({
  when: z.object({ all: z.array(Tag).default([]), none: z.array(Tag).default([]) }).default({ all: [], none: [] }),
  type: z.enum(["essential", "actionable", "note"]),
  md: z.string().min(1),
});
export type FeedbackLine = z.infer<typeof FeedbackLine>;

export const Approach = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  rank: z.number().int().positive(), // 1 = weakest, as in referenceSolutions
  title: z.string().min(1),
  graph: DesignGraph.optional(), // simulator problems
  model: DataModel.optional(), // count problems
  lab: LabDesign.optional(), // lab problems
  ...recognise,
  tradeoffsMd: z.string().min(1), // when it wins, when it loses, what it costs: our words
  expect: z.array(Expect).min(1),
  probes: z.array(Probe).default([]), // run on the learner's own design when it matches this approach
  feedback: z.array(FeedbackLine).default([]),
  refs: z.array(PageRef).default([]),
});
export type Approach = z.infer<typeof Approach>;

// What a wrong design does, checked by CI on the named test case (default: the first).
//   fails:      exactly these invariants fail (every other one passes)
//   bottleneck: the busiest node is of this type
//   p99_above:  an operation's p99 (default the worst) is above ms
//   count:      an operation's count lies in [min, max] (count problems; exact, counts have no noise)
// `probe` (spot questions only) names one of the question's probes, applied to the test case first.
const on = { testCase: z.string().optional(), probe: z.string().optional() };
export const Claim = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("fails"), ...on, invariants: z.array(z.string()) }),
  z.object({ kind: z.literal("bottleneck"), ...on, nodeType: ComponentType }),
  z.object({ kind: z.literal("p99_above"), ...on, op: z.string().optional(), ms: z.number().positive() }),
  z.object({ kind: z.literal("count"), ...on, op: z.string(), metric: z.enum(COUNT_METRICS), min: z.number().nonnegative().optional(), max: z.number().nonnegative().optional() }),
]);
export type Claim = z.infer<typeof Claim>;

export const WrongDesign = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  graph: DesignGraph.optional(),
  model: DataModel.optional(),
  lab: LabDesign.optional(),
  ...recognise,
  whyMd: z.string().min(1), // why it fails, quoting only what `claims` verify
  claims: z.array(Claim).min(1),
  refs: z.array(PageRef).default([]),
});
export type WrongDesign = z.infer<typeof WrongDesign>;

// "Predict the p99" (format predict): the start design's p99 on each test case lies in its band, which
// CI checks at three seeds. `op` defaults to the worst operation.
export const Predict = z.object({
  op: z.string().optional(),
  bands: z.array(z.object({ testCase: z.string(), low: z.number().nonnegative(), high: z.number().positive() })).min(1),
});
export type Predict = z.infer<typeof Predict>;

// "Spot the failure" (format failure): options about what the start design does, each a claim CI
// checks; exactly the answer holds. Probes here run on the start design (a cold cache, say) and an
// option's claim can name one. `whyMd` explains the option after the learner picks, with numbers.
export const Spot = z.object({
  promptMd: z.string().min(1),
  options: z.array(z.object({ id: z.string().regex(/^[a-z0-9-]+$/), label: z.string().min(1), claim: Claim, whyMd: z.string().min(1) })).min(3),
  answer: z.string(),
  probes: z.array(Probe).default([]),
});
export type Spot = z.infer<typeof Spot>;

// A variant knob. `target` says what the value sets: the main load's rps, every test case's burst
// multiplier, or a param on every start-graph node of a type. `default` is the authored value.
export const ParamSpec = z.object({
  label: z.string().min(1),
  unit: z.string().optional(),
  min: z.number(),
  max: z.number(),
  default: z.number(),
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("rps") }),
    z.object({ kind: z.literal("burst") }),
    z.object({ kind: z.literal("node"), nodeType: ComponentType, param: z.string() }),
  ]),
});
export type ParamSpec = z.infer<typeof ParamSpec>;

export const Problem = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string().min(1),
    pattern: PatternId,
    secondary: z.array(PatternId).default([]),
    tier: z.enum(["warmup", "core", "stretch"]),
    minutes: z.number().int().min(3).max(15),
    format: z.enum(["predict", "fix", "add", "pick", "failure", "key"]),
    // "sim": designs are graphs run by the simulator. "model": designs are data models counted against
    // `workload` (src/sim/counts.ts) and checked against `checks`, as chapter 2's scenarios are.
    // "lab": designs are index choices run in the Postgres lab (lab.pg) and checked against `labChecks`.
    grading: z.enum(["sim", "model", "lab"]).default("sim"),
    labChecks: z.array(LabCheck).default([]),
    domain: Domain.optional(),
    workload: Workload.optional(),
    checks: z.array(CountCheck).default([]),
    briefMd: z.string().min(1),
    refs: z.array(PageRef).min(1),
    params: z.record(z.string(), ParamSpec).default({}),
    start: DesignGraph.optional(), // fix, add and failure formats begin from this design
    palette: z.array(ComponentType).min(1),
    work: Work.optional(), // GH-119: hit rates and service times the work sets, as on a scenario
    testCases: z.array(TestCase).default([]), // sim problems: the main one first; invariants are the pass bar
    // Two or more of each, except a spot question with no fix step (its options are the mistakes).
    approaches: z.array(Approach).default([]),
    wrong: z.array(WrongDesign).default([]), // the common mistakes: the only content CI can falsify
    predict: Predict.optional(),
    spot: Spot.optional(),
    // What the simulator cannot show in this problem, said plainly to the learner.
    limitsMd: z.array(z.string().min(1)).default([]),
    // Explain-back (GH-67): the points a good one-to-three-sentence "why" covers, in our words. The
    // tutor marks which were covered; it never scores.
    explainChecks: z.array(z.string().min(1)).default([]),
    // Labs (GH-86): real engines run on the learner's machine. Traffic for a cache lab (keys and Zipf
    // skew, optional popularity shift) and a Postgres lab (one table, a query, candidate indexes).
    lab: z
      .object({
        cache: z.object({ keyspace: z.number().int().min(1).max(1_000_000), skew: z.number().min(0).max(4), shiftEvery: z.number().int().positive().optional() }).optional(),
        pg: z.object({ table: z.string().min(1), rows: z.number().int().min(1).max(1_000_000), query: z.string().min(1), indexes: z.array(z.string().min(1)).default([]) }).optional(),
        // GH-88: a seeded workload, the design the learner starts from, and the settings they may change.
        lsm: z
          .object({
            workload: z.object({
              ops: z.number().int().min(1).max(400_000),
              writeShare: z.number().min(0).max(1),
              deleteShare: z.number().min(0).max(1).default(0),
              absentShare: z.number().min(0).max(1).default(0),
              keyspace: z.number().int().min(1).max(1_000_000),
              skew: z.number().min(0).max(4),
              seed: z.number().int().default(1),
            }),
            start: LsmSettings.default({}),
            controls: z.array(z.enum(["engine", "compaction", "memtableKeys", "bitsPerKey", "compactionRate", "pageBytes"])).min(1),
          })
          .optional(),
      })
      .optional(),
  })
  .superRefine((p, ctx) => {
    if (["fix", "add", "failure"].includes(p.format) && !p.start) ctx.addIssue({ code: "custom", path: ["start"], message: `a ${p.format} problem needs a start design` });
    if (!p.spot && p.approaches.length < 2) ctx.addIssue({ code: "custom", path: ["approaches"], message: "a problem needs two approaches" });
    if (!p.spot && p.wrong.length < 2) ctx.addIssue({ code: "custom", path: ["wrong"], message: "a problem needs two wrong designs" });
    if (p.format === "predict" && !p.predict) ctx.addIssue({ code: "custom", path: ["predict"], message: "a predict problem needs bands" });
    if (p.format === "predict" && !p.start) ctx.addIssue({ code: "custom", path: ["start"], message: "a predict problem needs a start design" });
    const model = p.grading === "model";
    const labbed = p.grading === "lab";
    if (labbed) {
      if (!p.lab?.pg === !p.lab?.lsm) ctx.addIssue({ code: "custom", path: ["lab"], message: "a lab problem needs lab.pg or lab.lsm, not both" });
      if (p.labChecks.length === 0) ctx.addIssue({ code: "custom", path: ["labChecks"], message: "a lab problem needs checks" });
      if (p.start || p.spot || p.predict || p.testCases.length || p.domain || p.workload) ctx.addIssue({ code: "custom", message: "a lab problem has no start design, question, test cases or data model" });
      for (const [list, key] of [[p.approaches, "approaches"], [p.wrong, "wrong"]] as const) {
        list.forEach((d, i) => {
          if (!d.lab || d.graph || d.model) ctx.addIssue({ code: "custom", path: [key, i], message: `${d.id} needs a lab design and no graph or data model` });
        });
      }
    }
    if (!model && !labbed && p.testCases.length === 0) ctx.addIssue({ code: "custom", path: ["testCases"], message: "a simulator problem needs a test case" });
    if (model) {
      if (!p.domain || !p.workload) return ctx.addIssue({ code: "custom", path: ["domain"], message: "a count problem needs a domain and a workload" });
      if (p.checks.length === 0) ctx.addIssue({ code: "custom", path: ["checks"], message: "a count problem needs checks" });
      if (p.start || p.spot || p.predict || p.testCases.length) ctx.addIssue({ code: "custom", message: "a count problem has no start design, question or test cases" });
      const ents = new Set(p.domain.entities.map((e) => e.id));
      const rels = new Set(p.domain.relationships.map((r) => r.id));
      p.workload.forEach((op, i) => {
        const names = [op.entity, ...(op.kind === "read" ? op.follow : op.kind === "traverse" ? [op.via] : [])];
        for (const [k, id] of names.entries()) if (k === 0 ? !ents.has(id) : !rels.has(id)) ctx.addIssue({ code: "custom", path: ["workload", i], message: `${op.id} names ${id}, not in the domain` });
      });
      const ops = new Set(p.workload.map((o) => o.id));
      p.checks.forEach((c, i) => {
        if (!ops.has(c.op)) ctx.addIssue({ code: "custom", path: ["checks", i], message: `unknown operation ${c.op}` });
      });
    }
    // Each design is a graph on a simulator problem and a data model, true to the domain, on a count one.
    for (const [list, key] of labbed ? [] : ([[p.approaches, "approaches"], [p.wrong, "wrong"]] as const)) {
      list.forEach((d, i) => {
        if (model ? !d.model || d.graph : !d.graph || d.model) ctx.addIssue({ code: "custom", path: [key, i], message: `${d.id} needs ${model ? "a data model and no graph" : "a graph and no data model"}` });
        if (model && d.model && p.domain) for (const gap of domainGaps(d.model, p.domain)) ctx.addIssue({ code: "custom", path: [key, i, "model"], message: `${d.id}: ${gap}` });
      });
    }
    const cases = new Map<string, { invariants: { id: string }[] }>(model ? [[COUNTS_CASE, { invariants: p.checks }]] : labbed ? [[LAB_CASE, { invariants: p.labChecks }]] : p.testCases.map((t) => [t.id, t]));
    const mainCase = model ? COUNTS_CASE : labbed ? LAB_CASE : p.testCases[0]?.id;
    const invariantIds = (tc: string) => new Set(cases.get(tc)?.invariants.map((i) => i.id) ?? []);
    p.predict?.bands.forEach((b, i) => {
      if (!cases.has(b.testCase)) ctx.addIssue({ code: "custom", path: ["predict", "bands", i], message: `unknown test case ${b.testCase}` });
      if (b.low >= b.high) ctx.addIssue({ code: "custom", path: ["predict", "bands", i], message: "low must be below high" });
    });
    if (p.spot) {
      const s = p.spot;
      if (!p.start) ctx.addIssue({ code: "custom", path: ["start"], message: "a spot question needs a start design" });
      if (!s.options.some((o) => o.id === s.answer)) ctx.addIssue({ code: "custom", path: ["spot", "answer"], message: `no option ${s.answer}` });
      if (new Set(s.options.map((o) => o.id)).size !== s.options.length) ctx.addIssue({ code: "custom", path: ["spot", "options"], message: "option ids repeat" });
      const probes = new Set(s.probes.map((x) => x.id));
      s.options.forEach((o, i) => {
        if (o.claim.probe && !probes.has(o.claim.probe)) ctx.addIssue({ code: "custom", path: ["spot", "options", i], message: `unknown probe ${o.claim.probe}` });
        const tc = o.claim.testCase ?? mainCase;
        if (!cases.has(tc)) ctx.addIssue({ code: "custom", path: ["spot", "options", i], message: `unknown test case ${tc}` });
        else if (o.claim.kind === "fails") for (const id of o.claim.invariants) if (!invariantIds(tc).has(id)) ctx.addIssue({ code: "custom", path: ["spot", "options", i], message: `${tc} has no invariant ${id}` });
      });
    }
    const ids = [...p.approaches.map((a) => a.id), ...p.wrong.map((w) => w.id)];
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "approach and wrong-design ids must be unique" });
    p.approaches.forEach((a, i) => {
      a.expect.forEach((e, j) => {
        if (!cases.has(e.testCase)) return ctx.addIssue({ code: "custom", path: ["approaches", i, "expect", j], message: `unknown test case ${e.testCase}` });
        const inv = invariantIds(e.testCase);
        for (const id of [...e.pass, ...e.fail]) if (!inv.has(id)) ctx.addIssue({ code: "custom", path: ["approaches", i, "expect", j], message: `${e.testCase} has no invariant ${id}` });
      });
      if (new Set(a.probes.map((pr) => pr.id)).size !== a.probes.length) ctx.addIssue({ code: "custom", path: ["approaches", i, "probes"], message: "probe ids repeat" });
    });
    p.wrong.forEach((w, i) => {
      w.claims.forEach((c, j) => {
        if (c.probe) ctx.addIssue({ code: "custom", path: ["wrong", i, "claims", j], message: "probes in claims are for spot questions" });
        const tc = c.testCase ?? mainCase;
        if (!cases.has(tc)) return ctx.addIssue({ code: "custom", path: ["wrong", i, "claims", j], message: `unknown test case ${tc}` });
        if ((c.kind === "count") !== model && c.kind !== "fails") ctx.addIssue({ code: "custom", path: ["wrong", i, "claims", j], message: `a ${c.kind} claim does not fit a ${p.grading} problem` });
        if (c.kind === "count" && !p.workload?.some((o) => o.id === c.op)) ctx.addIssue({ code: "custom", path: ["wrong", i, "claims", j], message: `unknown operation ${c.op}` });
        if (c.kind === "fails") for (const id of c.invariants) if (!invariantIds(tc).has(id)) ctx.addIssue({ code: "custom", path: ["wrong", i, "claims", j], message: `${tc} has no invariant ${id}` });
      });
    });
    for (const [k, s] of Object.entries(p.params)) {
      if (!(s.min <= s.default && s.default <= s.max)) ctx.addIssue({ code: "custom", path: ["params", k], message: "default must lie in [min, max]" });
      if (s.target.kind === "node" && !p.start?.nodes.some((n) => n.type === (s.target as { nodeType: string }).nodeType))
        ctx.addIssue({ code: "custom", path: ["params", k], message: `the start design has no ${s.target.nodeType}` });
    }
  });
export type Problem = z.infer<typeof Problem>;
