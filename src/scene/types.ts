// Scene data. A scene is a fixed cast of entities and links; each step says which of them are on
// stage and how they behave. Steps are authored with metric names, never numbers: bind.ts turns a
// StepSpec into a StepState by reading a Metrics map computed from the simulator (model.ts).
import type { PublicRef } from "@/src/content/public";

export type Tone = "neutral" | "compute" | "memory" | "storage" | "async" | "model";
// The component kinds the scene kit draws. A subset of ComponentType: the chapter scenes use these,
// and newer palette types (CDN, object store, ...) appear on the whiteboard, not in the scene kit.
export type SceneComponentKind = "client" | "load_balancer" | "app_server" | "cache" | "database" | "queue" | "llm_call";
// Data-model kinds (chapter 2): a table of rows, a JSON document, a graph vertex, a query or code
// card, and a layer (one floor in a stack of models). Chapter 3 adds "cells": a flat strip or grid of
// cells, for a log file, a B-tree page, a column file or a bit array (a Bloom filter, a bitmap).
export type ModelKind = "table" | "document" | "vertex" | "code" | "layer" | "cells";
export type EntityKind = SceneComponentKind | "crowd" | "followers" | "author" | ModelKind;

// What a block says about itself on hover (GH-56): one plain line, then at most three sentences.
// It cites the section that says so, or is marked ours: our example system or general knowledge.
export type Cited = { ref: PublicRef; ours?: never } | { ours: true; ref?: never };
export type Explain = { line: string; why: string[] } & Cited;

export type Entity = {
  id: string;
  kind: EntityKind;
  at: [x: number, y: number]; // floor cell of the footprint's back corner
  label: string;
  aka?: string[]; // other names the step text uses for it ("US" for "United States"): the phone keeps it in view
  tone?: Tone;
  shards?: number; // database: up to 8 small cylinders
  faultedShard?: number; // database (sharded): 0-based index of one failing/slow cylinder
  instances?: number; // app_server: up to 4 slabs, then a "×n" tag
  scale?: number; // visual scale multiplier for vertical scale-up (e.g. 1.38) or compact helpers
  variant?: "timelines" | "celebrity" | "search" | "worker" | "monitor" | "router" | "fleet" | "person" | "place" | "graph" | "tree" | CellsVariant;
  rows?: number; // table, document, code: rows or lines drawn on the top face (default 4)
  cols?: number; // table: columns drawn (default 2, a key column and the rest), e.g. 3 for (subject, predicate, object)
  cells?: number; // cells: how many cells the strip holds (default 6); log, page and bits run along x, column along y
  priority?: number; // label priority when two labels collide (higher stays expanded)
  explain?: Explain; // every lesson and chapter-map block has one (explain.test.ts)
};

// A cells block: log (records appended left to right), page (a B-tree page of keys), column (one
// column's values, top to bottom) or bits (a bit array).
export type CellsVariant = "log" | "page" | "column" | "bits";
// What one step shows in a cells block. Cells index left to right, then row by row. `n`: cells
// filled (the rest are drawn empty); lit: read or matched; stale: superseded, greyed; bad: torn,
// deleted or rejected; text: up to about 6 characters per cell, on its top face. `head` is a reader:
// it sweeps from cell 0 to `head`, or jumps straight there with `jump`; under reduced motion it rests
// on `head`.
// A disk fleet (ch. 1): how many disks, and how many die a day on average (disks / MTTF in days).
export type FleetView = { disks: number; perDay: number };
export type CellView = { n?: number; lit?: number[]; stale?: number[]; bad?: number[]; text?: string[]; head?: number; jump?: boolean };

export type LinkStyle = "idle" | "active" | "async" | "warn" | "cut" | "off";
export type Link = {
  id: string;
  from: string;
  to: string;
  ops: string[];
  offset?: number; // cells, sideways, for parallel links
  // Which floor axis an L-shaped link runs along first, to pick the face it enters; "direct" runs one
  // straight floor line instead, for blocks stacked on a floor diagonal (one screen column or row).
  bend?: "x" | "y" | "direct";
};
export type Op = "read" | "write" | "fanout" | "reply" | "fail";
export type PacketTint = "shardA" | "shardB";

// ---- authored (content/<book>/<ch>/scenes/*.ts) -------------------------------------------------

export type Metrics = Record<string, number>;
export type Format = "int" | "pct" | "times" | "ms" | "ratio" | "x" | "days" | "pass";
export type Level = "ok" | "warn" | "bad";

export type ChipSpec = { id: string; label: string; metric: string; format: Format; level?: Level; levelFrom?: string /* a utilisation metric */ };
// quiet: the packets illustrate a single operation, not a rate, so no "n/s" tag is drawn for them.
export type FlowSpec = { link: string; op: Op; rate: string; fanout?: string; tint?: PacketTint; speed?: number; quiet?: boolean };
// Text may hold "{metric}" or "{metric|format}" placeholders, filled by bind.ts.
export type FlagSpec = { at: string; text: string; level: "warn" | "bad"; when?: string /* shown when this metric is >= 1 */ };
export type SliderSpec = { id: string; label: string; min: number; max: number; scale: "linear" | "log"; input: string /* FanoutInput key */; unit?: string /* for screen readers: "followers" */; start?: number /* where it starts (default: the block's slider) */ };
export type CalloutKind = "key" | "good" | "watch";
export type Tag = "setup" | "problem" | "solution" | "insight" | "recap";

export type ViewSpec = {
  show: string[];
  ghost?: string[]; // entities drawn as a dashed outline ("to be designed")
  down?: string[]; // entities rendered in a dimmed/faulted visual state (crashed, failed, corrupted)
  highlight?: string[]; // entities given a subtle floor ring (newly added or sole changing component)
  links: Record<string, LinkStyle>;
  flows: FlowSpec[];
  util: Record<string, string>; // entity id -> utilisation metric
  flags?: FlagSpec[];
  stacks?: Record<string, string>; // entity id -> metric: a node that holds work shows queued squares
  queueFill?: Record<string, number>; // queue entity id -> filled slots (0..5)
  tags?: Record<string, string>; // entity id -> short text beside the name, e.g. "{reads} reads/s"
  linkTags?: Record<string, string>; // link id -> short caption beside the link, e.g. "keys A–M"
  rows?: Record<string, number>; // table/document/code id -> rows drawn this step (tables split and join, documents grow)
  scan?: Record<string, Scan>; // table/code id -> a query running over its rows
  cells?: Record<string, CellView>; // cells id -> what its cells show this step
  fleet?: Record<string, { disks: string; perDay: string }>; // fleet id -> metrics: disks owned, deaths a day
};
// A query over a table's rows: "loop" walks a cursor row by row (imperative code); "sweep" lights
// every matching row at once (a declarative query). `match` lists the 0-based rows that qualify.
export type Scan = { mode: "loop" | "sweep"; match: number[] };
// phoneFocus: on phones, frame these blocks of the pane; the rest stay drawn, partly off the edge.
export type PaneSpec = ViewSpec & { label: string; phoneFocus?: string[] };

// A flat chart beside (or instead of) the iso stage. Values come from series (arrays) and metrics.
export type Series = Record<string, number[]>;
export type ChartSpec = {
  kind: "bars" | "histogram";
  series: string; // bars: one value per request; histogram: counts, with edges in "<series>.edges"; may hold "{metric}"
  sorted?: boolean; // bars: slide into ascending order
  markers?: { label: string; metric: string }[]; // vertical lines: p50, p99...
  limits?: { label: string; metric: string }[]; // dashed targets: "SLO: p99 under 1 s"
  highlightAbove?: string; // metric threshold above which bars highlight in tail/alert colour
  axis: string; // x-axis label (histogram) or y-axis label (bars)
};
export type Chart = {
  kind: ChartSpec["kind"];
  values: number[];
  edges: number[];
  sorted: boolean;
  markers: { label: string; value: number }[];
  limits: { label: string; value: number }[];
  highlightAbove?: number;
  axis: string;
};

// "What if" (GH-73): the reader switches a step to another mechanism the book describes, or breaks one
// part. Each option overrides the step's view fields over the same metrics; `chips` replaces the
// step's chips when given. `base` names the step as written ("Fan-out on write").
export type WhatIfOption = Partial<ViewSpec> & { id: string; label: string; note: string; chips?: ChipSpec[] } & Cited;
export type WhatIfSpec = { label: string; base: string; options: WhatIfOption[] };
// Predict, then reveal (GH-74): one guess before the step's numbers show. The answer key is the
// book's claim, so it always cites; `why` may name metrics ("{write.util|pct}").
export type PredictSpec = { question: string; options: { id: string; label: string }[]; answer: string; why: string; ref: PublicRef };

export type StepSpec = ViewSpec & {
  id: string;
  name: string; // short, for the stepper and "Next: <name>"
  title: string;
  tag: Tag;
  chips: ChipSpec[];
  // phoneShow: on phones, draw only these blocks (plus the phone focus), for figures too dense
  // to label on a phone; the "Whole system" button still shows everything.
  camera: { focus: string[]; phoneFocus?: string[]; phoneShow?: string[] };
  body: string[];
  callout: { kind: CalloutKind; text: string };
  changed: { sign: "+" | "−" | "~"; text: string }[];
  card?: { label: string; text: string }; // requirement card, HTML in the step panel
  control?: SliderSpec;
  panes?: PaneSpec[]; // side-by-side compare
  lesson?: string; // lesson.md step this belongs to ("3.3"): the panel shows its book example
  chart?: ChartSpec;
  opLabels?: Partial<Record<Op, string>>; // this step's names for packet kinds in the legend ("Lookup")
  timeline?: TimelineSpec; // rows of bars under the stage (TimeBars.tsx)
  whatIf?: WhatIfSpec;
  predict?: PredictSpec;
  note?: string; // this step's line on whose numbers these are, when it differs from the block's sourceNote
};

// `value` and `when` are metric names (or a literal width); a row shows when `when` is at least 1.
export type TimeTone = "work" | "wait" | "net" | "slow";
export type TimelineSpec = {
  title: string;
  rows: { label: string; when?: string; segs: { text: string; value: number | string; tone: TimeTone }[] }[];
  barrier?: string; // caption for a dashed line at the end of the longest row shown
  scale?: number | string; // the axis end, if rows can appear and disappear (default: the longest row)
};

export type SceneSpec = {
  id: string;
  title: string;
  entities: Entity[];
  links: Link[];
  legend: Op[];
  steps: StepSpec[];
};

// ---- bound (what the stage renders) -------------------------------------------------------------

export type Flow = { link: string; op: Op; perSecond: number; fanout?: number; tint?: PacketTint; speed?: number; quiet?: boolean };
export type Chip = { id: string; label: string; value: string; raw: number; level: Level; changed?: boolean; before?: number };
export type Flag = { at: string; text: string; level: "warn" | "bad" };

export type View = {
  show: string[];
  ghost: string[];
  down?: string[];
  highlight?: string[];
  links: Record<string, LinkStyle>;
  flows: Flow[];
  util: Record<string, number>;
  flags: Flag[];
  held: Record<string, number>; // entity id -> queued squares to draw
  queueFill?: Record<string, number>;
  tags: Record<string, string>;
  linkTags?: Record<string, string>;
  rows?: Record<string, number>;
  scan?: Record<string, Scan>;
  cells?: Record<string, CellView>;
  fleet?: Record<string, FleetView>;
  // Phones: instance counts (×128) leave the stage label for the step's notes, so a crowded
  // phone stage loses no information.
  countsOff?: boolean;
  // Phones: a link tag with no slot beside its shaft becomes a numbered marker on the shaft, and the
  // step's notes say which edge each number names.
  markTags?: boolean;
};
export type Pane = View & { label: string; phoneFocus?: string[] };

export type StepState = View & {
  id: string;
  name: string;
  title: string;
  tag: Tag;
  chips: Chip[];
  // phoneShow: on phones, draw only these blocks (plus the phone focus), for figures too dense
  // to label on a phone; the "Whole system" button still shows everything.
  camera: { focus: string[]; phoneFocus?: string[]; phoneShow?: string[] };
  body: string[];
  callout: { kind: CalloutKind; text: string };
  changed: { sign: "+" | "−" | "~"; text: string }[];
  card?: { label: string; text: string };
  control?: SliderSpec;
  panes?: Pane[];
  lesson?: string;
  chart?: Chart;
  whatIf?: { label: string; base: string; options: WhatIf[] };
  predict?: PredictSpec;
};
export type WhatIf = View & { id: string; label: string; note: string; chips: Chip[] } & Cited;

// A chapter: lesson.md gives the order and the text; scene blocks replace runs of lesson steps.
export type SceneBlock = {
  scene: SceneSpec;
  title: string; // the tree's name for the block, e.g. "Twitter's home timelines"
  covers: string[]; // lesson step ids this scene teaches, in order
  featured?: boolean; // a book example worth finding from the tree
  metrics: (slider: number) => Metrics;
  series?: () => Series; // arrays for charts (fixed runs: they do not follow the slider)
  slider?: number; // the slider's starting value
  base?: number; // the value steps without the slider use (default 1: e.g. no celebrity)
  source?: "simulator" | "book"; // where the scene's numbers come from (default simulator)
  sourceNote?: string; // the legend's line on whose numbers these are, when a block mixes the book's with ours
};
export type ChapterOutline = { blocks: SceneBlock[] };

// A chapter at a glance, for the book page card: one still step drawn with the lesson kit.
// phoneShow: the blocks a phone card draws, when the whole map is too wide for it.
export type ChapterMapSpec = { chapter: number; scene: SceneSpec; metrics: Metrics; caption: string; phoneShow?: string[] };
