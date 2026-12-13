// Scenario content. A scenario is two files in content/<book>/<chapter>/scenarios/<id>/:
//   scenario.json  public, may ship to the browser
//   hidden.json    server-only: fact sheet, estimate bands, rubric. Only server code imports it
//                  (through src/content/hidden.ts, which imports "server-only").
import { z } from "zod";
import { ComponentType } from "./components";
import { DesignGraph } from "./graph";
import { Failure, LoadProfile, TestCase } from "./sim";

// `page` is the page in our PDF (books/<book>.pdf, a calibre ebook without print page numbers), used
// by the citation check against the index. People see the chapter and `section` heading instead,
// e.g. "DDIA 1e, ch. 1, Describing Load", which holds for every printing.
export const PageRef = z.object({
  book: z.string(),
  chapter: z.number().int(),
  page: z.number().int().positive(),
  section: z.string().optional(), // required for new content; optional only until chapter 1 is updated
});

// Data-model scenarios (ADR 0009). A learner states a data model: stores of a kind, entities kept
// in them, and relationships, each stored by embedding, by reference or by copying. Sizes and fan-outs
// are example values of ours, never the book's; the counts built from them are labelled so.
export const DataModelKind = z.enum(["relational", "document", "graph"]);
export type DataModelKind = z.infer<typeof DataModelKind>;
// embedded: the `to` records live inside each `from` record (a nested list, a JSON column, properties).
// reference: `from` holds an id of a `to` record (a foreign key, a document reference, a graph edge).
// copied: `from` holds a copy of the `to` record's human-meaningful fields (denormalised).
export const Storage = z.enum(["embedded", "reference", "copied"]);
export const Cardinality = z.enum(["one_to_many", "many_to_one", "many_to_many"]);

export const DataModel = z
  .object({
    stores: z.array(z.object({ id: z.string().min(1), kind: DataModelKind, label: z.string().optional() })).min(1),
    entities: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.string(),
          store: z.string(), // a store id
          count: z.number().positive(), // how many records (example value, ours)
        }),
      )
      .min(1),
    relationships: z.array(
      z.object({
        id: z.string().min(1),
        from: z.string(), // entity id
        to: z.string(), // entity id; the same as `from` for a self-relationship, e.g. location within location
        label: z.string().optional(),
        cardinality: Cardinality,
        per: z.number().positive(), // average `to` records per `from` record (example value, ours)
        storage: Storage,
      }),
    ),
  })
  .superRefine((m, ctx) => {
    const stores = new Set(m.stores.map((s) => s.id));
    const entities = new Map(m.entities.map((e) => [e.id, e]));
    m.entities.forEach((e, i) => {
      if (!stores.has(e.store)) ctx.addIssue({ code: "custom", path: ["entities", i, "store"], message: `unknown store ${e.store}` });
    });
    m.relationships.forEach((r, i) => {
      const a = entities.get(r.from);
      const b = entities.get(r.to);
      if (!a || !b) ctx.addIssue({ code: "custom", path: ["relationships", i], message: `unknown entity in ${r.id}` });
      // Embedding puts one record inside another, so both have to be in the same store.
      else if (r.storage === "embedded" && a.store !== b.store) ctx.addIssue({ code: "custom", path: ["relationships", i, "storage"], message: `${r.id} embeds across stores` });
    });
  });
export type DataModel = z.infer<typeof DataModel>;

// A model scenario fixes the domain: which entities and relationships exist, and their sizes
// (example values, ours). The learner chooses the stores, where each entity lives and how each
// relationship is stored; the workload names domain ids, so every learner's model answers it.
export const Domain = z.object({
  entities: z.array(z.object({ id: z.string().min(1), label: z.string(), count: z.number().positive() })).min(1),
  relationships: z.array(z.object({ id: z.string().min(1), from: z.string(), to: z.string(), label: z.string().optional(), cardinality: Cardinality, per: z.number().positive() })),
});
export type Domain = z.infer<typeof Domain>;

// Where a model departs from the domain: a missing or extra id, or a size or cardinality changed.
export function domainGaps(model: DataModel, domain: Domain): string[] {
  const gaps: string[] = [];
  const ents = new Map(model.entities.map((e) => [e.id, e]));
  const rels = new Map(model.relationships.map((r) => [r.id, r]));
  for (const e of domain.entities) {
    const m = ents.get(e.id);
    if (!m) gaps.push(`entity ${e.id} is not placed in a store`);
    else if (m.count !== e.count) gaps.push(`entity ${e.id} has count ${m.count}, not ${e.count}`);
  }
  for (const r of domain.relationships) {
    const m = rels.get(r.id);
    if (!m) gaps.push(`relationship ${r.id} has no storage`);
    else if (m.from !== r.from || m.to !== r.to || m.cardinality !== r.cardinality || m.per !== r.per) gaps.push(`relationship ${r.id} differs from the domain`);
  }
  const known = new Set([...domain.entities.map((e) => e.id), ...domain.relationships.map((r) => r.id)]);
  for (const id of [...ents.keys(), ...rels.keys()]) if (!known.has(id)) gaps.push(`${id} is not in the domain`);
  return gaps;
}

// What the application does to the data, with rates (example values, ours).
//   read:     fetch one `entity` record and the records reached through `follow`, in that order
//   update:   change the human-meaningful fields of one `entity` record, everywhere they are kept
//   traverse: from one `entity` record, follow the self-relationship `via` to `depth` levels
const opBase = { id: z.string().min(1), label: z.string(), perSecond: z.number().nonnegative(), entity: z.string() };
export const WorkloadOp = z.discriminatedUnion("kind", [
  z.object({ ...opBase, kind: z.literal("read"), follow: z.array(z.string()).default([]) }),
  z.object({ ...opBase, kind: z.literal("update") }),
  z.object({ ...opBase, kind: z.literal("traverse"), via: z.string(), depth: z.number().int().positive(), maxDepth: z.number().int().positive().optional() }),
]);
export type WorkloadOp = z.infer<typeof WorkloadOp>;
export const Workload = z.array(WorkloadOp).min(1);
export type Workload = z.infer<typeof Workload>;

// The counts for one operation on one data model (src/sim/counts.ts).
export const COUNT_METRICS = ["lookups", "roundTrips", "copiesUpdated", "joinDepth", "hops"] as const;
export type CountMetric = (typeof COUNT_METRICS)[number];
export type Counts = Record<CountMetric, number>;
// error: the model cannot answer this operation (a missing entity or relationship); counts are zero.
export type OpCounts = Counts & { op: string; label: string; kind: WorkloadOp["kind"]; perSecond: number; error?: string };

export const ReferenceSolution = z.object({
  id: z.string(),
  rank: z.number().int().positive(), // 1 = worst; the reveal runs from worst to best
  title: z.string(),
  graph: DesignGraph,
  whyMd: z.string(), // original writing: why it wins or loses
  refs: z.array(PageRef).default([]),
  model: DataModel.optional(), // the solution's data model; required when the scenario grades by model
  // Our own reasoning beyond the book (e.g. an AI-native design): the citation check (rag:cite)
  // reports it as "ours" instead of judging it against the book.
  ours: z.boolean().optional(),
});

// "Break it" (GH-57): one change run against the learner's own design after a normal run, so they see
// what fails and why. Failures target a component type (`nodeType`), not a node id, because the
// learner's board has its own ids; write `nodeId: "*"` with them. `patch` sets params on every node
// of a type, e.g. a cache's hitRate at 0.2 for "steady state at a low hit rate". Failures add to the
// test case's own; a burst replaces the case's. A probe is off on a case that already has a spike or a
// failure on its type (caseConflict in src/sim/probe.ts). The same shape is
// meant to drive approach feedback later (M9), so it stays plain data. See src/sim/probe.ts.
export const Probe = z.object({
  id: z.string().min(1),
  label: z.string().min(1), // "Kill the cache"
  failures: z.array(Failure.extend({ nodeType: ComponentType })).default([]),
  burst: LoadProfile.shape.burst,
  patch: z.array(z.object({ nodeType: ComponentType, params: z.record(z.string(), z.number()) })).default([]),
  lessonMd: z.string().min(1), // one or two plain sentences: what this shows; our words
  ref: PageRef.optional(),
});
export type Probe = z.infer<typeof Probe>;

// GH-93: interview slices. A slice is one 30 to 45 minute round on one data path of a product ("play
// position" of a video service), with no book chapter. It lives in content/slices/<product>/<slice>/
// and is played at a level (mid, senior, staff) and a seeded variant. Its id is
// "slice.<product>.<slice>.<level>", with "@<seed>" for a variant (src/content/slices.ts).
export const LEVELS = ["mid", "senior", "staff"] as const;
export const Level = z.enum(LEVELS);
export type Level = z.infer<typeof Level>;
// Rungs of the follow-up ladder: L0 client to server, L1 a requirement, L2 the bottleneck, L3 "what
// about B?", L4 a failure, L5 a curveball.
export const RUNGS = ["L0", "L1", "L2", "L3", "L4", "L5"] as const;
export const Rung = z.enum(RUNGS);
export type Rung = z.infer<typeof Rung>;
export const SliceLevel = z.object({
  scopeMd: z.string().min(1), // what is in scope at this level, said before the round
  useCases: z.array(z.string().min(1)).min(1), // the use cases in scope, the deep one first
  rungs: z.array(Rung).min(1), // which rungs of the ladder this level climbs
  help: z.enum(["on", "request", "off"]), // hints: offered, on request, none
  passMd: z.string().min(1), // what passing looks like at this level
  costCapUsd: z.number().positive().optional(), // adds a monthly_cost_below check to every test case
});
export type SliceLevel = z.infer<typeof SliceLevel>;
// The sim runs a fraction of real scale (2M saves a second cannot run in a browser); the page says so.
export const SimScale = z.object({ fraction: z.number().positive().max(1), noteMd: z.string().min(1) });
// "What about B?" (GH-97): A against B, the fact whose value flips the choice, and the change that
// turns a board into B. The patch works by component type, as a probe does, because every learner's
// board has its own ids.
export const PairPatch = z.discriminatedUnion("op", [
  // add: puts a box on every arrow between the two types (only the arrows carrying `ops`, if given;
  // an arrow that carries more is split), with `profile` and `params` sized for this slice.
  z.object({ op: z.literal("add"), nodeType: ComponentType, between: z.tuple([ComponentType, ComponentType]), ops: z.array(z.string()).optional(), profile: z.string().optional(), params: z.record(z.string(), z.number()).default({}) }),
  z.object({ op: z.literal("remove"), nodeType: ComponentType }),
  z.object({ op: z.literal("set"), nodeType: ComponentType, params: z.record(z.string(), z.number()) }),
  z.object({ op: z.literal("load"), operation: z.string(), factor: z.number().positive() }), // scales one operation's rate
]);
export const Pair = z.object({
  id: z.string().min(1),
  a: z.object({ title: z.string().min(1), md: z.string().min(1) }),
  b: z.object({ title: z.string().min(1), md: z.string().min(1) }),
  flipFact: z.string().min(1), // a hidden fact id
  flipMd: z.string().min(1), // the number that flips it, in our words
  patch: z.array(PairPatch).default([]),
  // GH-97: where the flip fact can be run, the rate of one operation in the cell is swept from `from`
  // to `to` to find where B starts (or stops) winning. Absent where the sim cannot measure the flip.
  sweep: z.object({ op: z.string().min(1), from: z.number().positive(), to: z.number().positive(), steps: z.number().int().min(3).max(12), unit: z.string().min(1) }).optional(),
});
export type Pair = z.infer<typeof Pair>;
// Public non-book sources, linked and never quoted.
export const Source = z.object({ label: z.string().min(1), url: z.url() });

// GH-119: what the work decides, so the learner cannot type it. `hits`: for each read op, the share a
// cache or a CDN answers when it is the first one the read meets, and why in plain words (the page adds
// "about 90% of reads hit"). A cache or CDN behind another sees only what that one missed: `behindCdn`
// where a cache behind an edge still earns its own rate, else `again`. No `cdn` means the edge can
// answer none of it. `service`: how long this work takes on a named profile, where that is not the
// catalogue's figure. src/scenario/work.ts puts both on the learner's board before any run.
const HitShare = z.number().min(0).max(1);
export const OpHits = z.object({
  why: z.string().min(1), // "A few hot links take most clicks"
  cache: HitShare,
  cdn: HitShare.optional(),
  behindCdn: HitShare.optional(),
  again: HitShare.default(0.1),
});
export const Work = z.object({
  // How many times the average the peak is (GH-124). Machines are paid for at the peak, as they are
  // there all month; what is paid per use, at the average. Absent: the bill's own default.
  peakToAverage: z.object({ ratio: z.number().min(1), why: z.string().min(1), source: z.string().min(1) }).optional(),
  hits: z.record(z.string(), OpHits).default({}),
  service: z.array(z.object({ type: ComponentType, profile: z.string(), ms: z.number().positive() })).default([]),
});
export type Work = z.infer<typeof Work>;

export const ScenarioPublic = z
  .object({
  id: z.string(),
  book: z.string(), // "ddia-1e"; "slices" for a slice
  chapter: z.number().int().positive().optional(), // absent only on a slice, which has no chapter
  kind: z.enum(["classic", "ai_native"]),
  title: z.string(),
  timeLimitMin: z.number().int().positive(),
  briefMd: z.string(), // the interviewer's opener: product, users, the ask; never a fact that matters
  contextMd: z.string().default(""), // the context card: only what nobody should have to guess
  palette: z.array(ComponentType), // components offered on the whiteboard
  estimates: z.array(z.object({ id: z.string(), label: z.string(), unit: z.string() })),
  // "sim": the queue simulator runs the design against testCases (chapter 1). "model": the learner's
  // data model is counted against `workload` and checked against the hidden requirements (ADR 0009).
  grading: z.enum(["sim", "model"]).default("sim"),
  testCases: z.array(TestCase),
  domain: Domain.optional(),
  workload: Workload.optional(),
  // Charts on the results page: one operation's count across a range, yours against the references.
  // depth: a traverse's depth; count: one entity's record count (example values, ours).
  charts: z
    .array(
      z.object({
        op: z.string(),
        metric: z.enum(COUNT_METRICS),
        axis: z.discriminatedUnion("kind", [z.object({ kind: z.literal("depth") }), z.object({ kind: z.literal("count"), entity: z.string() })]),
        xs: z.array(z.number().positive()).min(2),
      }),
    )
    .default([]),
  referenceSolutions: z.array(ReferenceSolution).min(1),
  probes: z.array(Probe).default([]), // sim scenarios only: "Break it" on the learner's own design
  concepts: z.array(z.object({ term: z.string(), ref: PageRef })),
  // GH-90: traffic for the real cache lab on the run step (same shape as Problem.lab.cache), only
  // where the scenario's own numbers make a keyspace and skew honest.
  lab: z
    .object({ cache: z.object({ keyspace: z.number().int().min(1).max(1_000_000), skew: z.number().min(0).max(4), shiftEvery: z.number().int().positive().optional() }).optional() })
    .optional(),
  // GH-93: slice fields, all present on a slice and absent elsewhere (checked below).
  product: z.object({ id: z.string().min(1), title: z.string().min(1) }).optional(),
  slice: z.object({ id: z.string().min(1), title: z.string().min(1) }).optional(),
  level: Level.optional(), // the level this copy is played at; the loader sets it
  levels: z.object({ mid: SliceLevel, senior: SliceLevel, staff: SliceLevel }).optional(),
  simScale: SimScale.optional(),
  pairs: z.array(Pair).default([]),
  sources: z.array(Source).default([]),
  // GH-104: a constraint shift for the smallest-fix call: scale one op, and the fewest graph changes a fix needs.
  shift: z.object({ id: z.string(), label: z.string(), op: z.string(), factor: z.number().positive(), referenceDiff: z.number().int().positive() }).optional(),
  work: Work.optional(), // GH-119: hit rates and service times the work sets
  // GH-106: a disguised twin teaches this slice's lesson under another story; the reveal names it.
  disguise: z.object({ revealsAs: z.string() }).optional(),
  // GH-115: reference boxes the run cannot test, each with the reason in plain words.
  reviewOnly: z.array(z.object({ label: z.string(), type: ComponentType, why: z.string() })).optional(),
})
  .superRefine((s, ctx) => {
    const isSlice = !!s.product;
    if (isSlice) {
      for (const k of ["slice", "levels", "simScale"] as const) if (!s[k]) ctx.addIssue({ code: "custom", path: [k], message: `a slice needs ${k}` });
      if (s.chapter !== undefined) ctx.addIssue({ code: "custom", path: ["chapter"], message: "a slice has no chapter" });
    } else if (s.chapter === undefined) ctx.addIssue({ code: "custom", path: ["chapter"], message: "a scenario needs a chapter" });
    if (s.grading === "sim" && s.testCases.length === 0) ctx.addIssue({ code: "custom", path: ["testCases"], message: "a simulator scenario needs a test case" });
    if (s.grading !== "sim" && s.probes.length > 0) ctx.addIssue({ code: "custom", path: ["probes"], message: "probes run the simulator: sim scenarios only" });
    if (s.grading !== "model") return;
    if (!s.domain) return ctx.addIssue({ code: "custom", path: ["domain"], message: "a model scenario needs a domain" });
    if (!s.workload) return ctx.addIssue({ code: "custom", path: ["workload"], message: "a model scenario needs a workload" });
    const ents = new Set(s.domain.entities.map((e) => e.id));
    const rels = new Map(s.domain.relationships.map((r) => [r.id, r]));
    s.workload.forEach((op, i) => {
      const names = [op.entity, ...(op.kind === "read" ? op.follow : op.kind === "traverse" ? [op.via] : [])];
      for (const [k, id] of names.entries()) {
        if (k === 0 ? !ents.has(id) : !rels.has(id)) ctx.addIssue({ code: "custom", path: ["workload", i], message: `${op.id} names ${id}, not in the domain` });
      }
    });
    s.charts.forEach((c, i) => {
      const op = s.workload!.find((o) => o.id === c.op);
      if (!op) ctx.addIssue({ code: "custom", path: ["charts", i], message: `chart names unknown operation ${c.op}` });
      else if (c.axis.kind === "depth" && op.kind !== "traverse") ctx.addIssue({ code: "custom", path: ["charts", i], message: `a depth chart needs a traverse, not ${op.id}` });
      else if (c.axis.kind === "count" && !ents.has(c.axis.entity)) ctx.addIssue({ code: "custom", path: ["charts", i], message: `chart names unknown entity ${c.axis.entity}` });
    });
    s.referenceSolutions.forEach((r, i) => {
      if (!r.model) return ctx.addIssue({ code: "custom", path: ["referenceSolutions", i, "model"], message: `${r.id} needs a data model` });
      // A store is a database on the solution's board: the two must name the same thing (GH-42b).
      const dbs = new Set(r.graph.nodes.filter((n) => n.type === "database").map((n) => n.id));
      for (const st of r.model.stores) if (!dbs.has(st.id)) ctx.addIssue({ code: "custom", path: ["referenceSolutions", i, "model"], message: `${r.id}: store ${st.id} is not a database in its design` });
      for (const gap of domainGaps(r.model, s.domain!)) ctx.addIssue({ code: "custom", path: ["referenceSolutions", i, "model"], message: `${r.id}: ${gap}` });
    });
  });
export type ScenarioPublic = z.infer<typeof ScenarioPublic>;

// GH-87: what kind of thing a fact settles, so missed facts can be listed by kind after Clarify.
export const FACT_TAGS = ["functional", "nfr", "scale", "constraint"] as const;
export const FactTag = z.enum(FACT_TAGS);
export type FactTag = z.infer<typeof FactTag>;

// GH-87: an interviewer's follow-up in Reason, chosen by code when its trigger holds for this attempt
// and filled with the attempt's own numbers. No model call picks or writes it.
//   utilisation  the busiest node (of `nodeType`, if given) is above `above` (0..1+) on some test case
//   p99          the worst operation's p99 (or `op`'s) is above `above` ms on some test case
//   error_rate   the worst error rate is above `above` (0..1) on some test case
//   has_node / lacks_node   the design has, or lacks, a node of `nodeType`
//   count_over   a model scenario's operation `op` costs more than `max` of `metric`
//   always       a fallback, used after every triggered one
// Slots in `question`: {node} the busiest part's type, {util} its utilisation in %, {p99} in ms, {op}
// the operation, {errors} in %, {count} and {max} for counts, {case} the test case's label.
export const FollowUpTrigger = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("utilisation"), above: z.number().positive(), nodeType: ComponentType.optional() }),
  z.object({ kind: z.literal("p99"), above: z.number().positive(), op: z.string().optional() }),
  z.object({ kind: z.literal("error_rate"), above: z.number().min(0).max(1) }),
  z.object({ kind: z.literal("has_node"), nodeType: ComponentType }),
  z.object({ kind: z.literal("lacks_node"), nodeType: ComponentType }),
  z.object({ kind: z.literal("count_over"), op: z.string(), metric: z.enum(COUNT_METRICS), max: z.number().nonnegative() }),
  z.object({ kind: z.literal("always") }),
]);
export type FollowUpTrigger = z.infer<typeof FollowUpTrigger>;
export const FollowUp = z.object({
  id: z.string().min(1),
  trigger: FollowUpTrigger,
  question: z.string().min(1), // a template with the slots above
  good: z.string().min(1), // what a good answer holds; for the grader and review, never shown before submit
  level: Level,
  rung: Rung.optional(), // GH-93: a slice keeps the follow-ups on its level's rungs
});
export type FollowUp = z.infer<typeof FollowUp>;

// GH-87: the signals Review reports, each met or not yet, with evidence; never a hire verdict.
export const REVIEW_SIGNALS = ["navigation", "working_design", "compares_options", "ties_to_requirements", "failure_thinking"] as const;
export const ReviewSignal = z.enum(REVIEW_SIGNALS);
export type ReviewSignal = z.infer<typeof ReviewSignal>;

export const ScenarioHidden = z.object({
  id: z.string(), // same as the public id
  facts: z.array(
    z
      .object({
        id: z.string(),
        topic: z.string(), // what a question must be about to earn it
        answer: z.string(), // the only text the clarify model may answer from
        matters: z.boolean(), // counts towards the clarify score
        tag: FactTag,
        assume: z.string().optional(), // shown after Clarify when a fact that matters was never asked
        levels: z.array(Level).optional(), // GH-93: a slice fact asked only at these levels; absent = all
      })
      .refine((f) => !f.matters || !!f.assume, { message: "a fact that matters needs an assumption" }),
  ),
  estimateBands: z.array(z.object({ id: z.string(), low: z.number(), high: z.number() })), // ids match ScenarioPublic.estimates
  rubric: z.array(
    z.object({
      id: z.string(),
      check: z.string(), // a binary statement the grader marks pass or fail
      guide: z.string(), // what a pass looks like; for the grader, never shown before submit
      component: ComponentType.optional(), // check is about this kind of component; the grader names the node
      signal: ReviewSignal.optional(), // GH-87: which interview signal a pass is evidence of, for Review
      bars: z.object({ mid: z.string().optional(), senior: z.string().optional(), staff: z.string().optional() }).optional(), // GH-105: what a pass looks like at each level
    }),
  ),
  // Model scenarios: what the data model must do. With `code`, code marks it from the counts (ADR
  // 0005: code grades what code can); without, the AI grader marks it like a rubric check.
  requirements: z
    .array(
      z.object({
        id: z.string(),
        check: z.string(),
        guide: z.string(),
        code: z.object({ op: z.string(), metric: z.enum(COUNT_METRICS), max: z.number().nonnegative() }).optional(),
      }),
    )
    .default([]),
  followUps: z.array(FollowUp).default([]),
});
export type ScenarioHidden = z.infer<typeof ScenarioHidden>;

// content/<book>/book.json
export const Book = z.object({
  id: z.string(),
  title: z.string(),
  edition: z.string(),
  chapters: z.array(
    z.object({ n: z.number().int().positive(), title: z.string(), status: z.enum(["live", "coming"]) }),
  ),
});
export type Book = z.infer<typeof Book>;

// content/<book>/chNN/terms.json: key terms in the book's words, definitions in our own words.
export const Terms = z.array(z.object({ term: z.string(), definitionMd: z.string(), ref: PageRef }));
