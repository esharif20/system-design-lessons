// Chapter 3's scenes share chapter 2's shape: mostly book examples, few flows. `step` fills the empty
// parts so each scene file holds only what its step shows; refs name the printed section headings.
import type { Metrics, StepSpec } from "@/src/scene/types";

type Authored = Omit<StepSpec, "util" | "chips" | "flows" | "links" | "changed"> & Partial<Pick<StepSpec, "util" | "chips" | "flows" | "links" | "changed">>;

export const step = (s: Authored): StepSpec => ({ util: {}, chips: [], flows: [], links: {}, changed: [], ...s });

const ref = (section: string) => ({ book: "ddia-1e", chapter: 3, section });
export const SEC = {
  STRUCTURES: ref("Data Structures That Power Your Database"),
  HASH: ref("Hash Indexes"),
  SSTABLES: ref("SSTables and LSM-Trees"),
  CONSTRUCT: ref("Constructing and maintaining SSTables"),
  LSM: ref("Making an LSM-tree out of SSTables"),
  PERF: ref("Performance optimizations"),
  BTREES: ref("B-Trees"),
  RELIABLE: ref("Making B-trees reliable"),
  BOPT: ref("B-tree optimizations"),
  COMPARE: ref("Comparing B-Trees and LSM-Trees"),
  LSM_GOOD: ref("Advantages of LSM-trees"),
  LSM_BAD: ref("Downsides of LSM-trees"),
  OTHER: ref("Other Indexing Structures"),
  VALUES: ref("Storing values within the index"),
  MULTI: ref("Multi-column indexes"),
  FUZZY: ref("Full-text search and fuzzy indexes"),
  MEMORY: ref("Keeping everything in memory"),
  OLTP: ref("Transaction Processing or Analytics?"),
  WAREHOUSE: ref("Data Warehousing"),
  STARS: ref("Stars and Snowflakes: Schemas for Analytics"),
  COLUMNS: ref("Column-Oriented Storage"),
  COMPRESSION: ref("Column Compression"),
  SORT: ref("Sort Order in Column Storage"),
  WRITING: ref("Writing to Column-Oriented Storage"),
  CUBES: ref("Aggregation: Data Cubes and Materialized Views"),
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
