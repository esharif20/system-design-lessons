// Chapter 3 as a scene-led lesson. lesson.md sets the order and the words; each scene block takes over
// the lesson steps it covers. Steps no scene covers (the summary) show their lesson text.
import type { ChapterOutline } from "@/src/scene/types";
import { appendLogBlock } from "./scenes/append-log";
import { compactionBlock } from "./scenes/compaction";
import { sstableBlock } from "./scenes/sstable";
import { lsmEngineBlock } from "./scenes/lsm-engine";
import { btreeBlock } from "./scenes/btree";
import { btreeCrashBlock } from "./scenes/btree-crash";
import { compareBlock } from "./scenes/btree-vs-lsm";
import { indexShapesBlock } from "./scenes/index-shapes";
import { inMemoryBlock } from "./scenes/in-memory";
import { warehouseBlock } from "./scenes/warehouse";
import { columnStoreBlock } from "./scenes/column-store";

export const ch03: ChapterOutline = {
  blocks: [appendLogBlock, compactionBlock, sstableBlock, lsmEngineBlock, btreeBlock, btreeCrashBlock, compareBlock, indexShapesBlock, inMemoryBlock, warehouseBlock, columnStoreBlock],
};
