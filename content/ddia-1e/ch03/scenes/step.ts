// Chapter 3's scenes share chapter 2's shape: mostly book examples, few flows. `step` fills the empty
// parts so each scene file holds only what its step shows; refs name the printed section headings.
import type { FlowSpec, Metrics, StepSpec } from "@/src/scene/types";

type Authored = Omit<StepSpec, "util" | "chips" | "flows" | "links" | "changed"> & Partial<Pick<StepSpec, "util" | "chips" | "flows" | "links" | "changed">>;

// Chapter 3's packets show one operation at a time, never a rate, so every flow is quiet: no "n/s"
// tags, in panes and what-if options too.
const hush = <T extends { flows?: FlowSpec[] }>(v: T): T => (v.flows ? { ...v, flows: v.flows.map((f) => ({ ...f, quiet: true })) } : v);

export const step = (s: Authored): StepSpec => {
  const out: StepSpec = hush({ util: {}, chips: [], flows: [], links: {}, changed: [], ...s });
  return {
    ...out,
    ...(out.panes ? { panes: out.panes.map(hush) } : {}),
    ...(out.whatIf ? { whatIf: { ...out.whatIf, options: out.whatIf.options.map(hush) } } : {}),
  };
};

const ref = (section: string) => ({ book: "ddia-1e", chapter: 3, section });
// The book index knows the chapter's second-level headings, so a subsection's claims cite the heading
// above it: the SSTable, B-tree and comparison subsections, and the four under Other Indexing Structures.
const SSTABLES = ref("SSTables and LSM-Trees"), BTREES = ref("B-Trees"), COMPARE = ref("Comparing B-Trees and LSM-Trees");
const OTHER = ref("Other Indexing Structures");
export const SEC = {
  STRUCTURES: ref("Data Structures That Power Your Database"),
  HASH: ref("Hash Indexes"),
  SSTABLES, CONSTRUCT: SSTABLES, LSM: SSTABLES, PERF: SSTABLES,
  BTREES, RELIABLE: BTREES, BOPT: BTREES,
  COMPARE, LSM_GOOD: COMPARE, LSM_BAD: COMPARE,
  OTHER, VALUES: OTHER, MULTI: OTHER, FUZZY: OTHER, MEMORY: OTHER,
  OLTP: ref("Transaction Processing or Analytics?"),
  WAREHOUSE: ref("Data Warehousing"),
  STARS: ref("Stars and Snowflakes: Schemas for Analytics"),
  COLUMNS: ref("Column-Oriented Storage"),
  COMPRESSION: ref("Column Compression"),
  SORT: ref("Sort Order in Column Storage"),
  WRITING: ref("Writing to Column-Oriented Storage"),
  CUBES: ref("Aggregation: Data Cubes and Materialized Views"),
  SUMMARY: ref("Summary"),
} as const;

// The packet rate every chapter 3 flow uses: it sets how many packets are drawn and is never shown.
export const CH3_RPS = 600;
export const CH3_METRICS: Metrics = { rps: CH3_RPS };

export const CH3_NOTE = "Packets illustrate. Book names, keys and figure numbers come from the chapter; record sizes, sample records and counts marked (example) are ours.";

// A block's floor position from where it should sit on screen (x across, y down, in px at scale 1).
export const onScreen = (X: number, Y: number, w: number, d: number): [number, number] => [
  Math.round(((X / 28 + Y / 14) / 2 - w / 2) * 100) / 100,
  Math.round(((Y / 14 - X / 28) / 2 - d / 2) * 100) / 100,
];
