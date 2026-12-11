// Jargon the labs use, in our own words: a one-line plain gloss for first use and a longer line for the
// hover card. Keys are lower case; `glossOf` finds a term however it is capitalised.
export type LabTerm = { term: string; gloss: string; definition: string };

export const LAB_TERMS: LabTerm[] = [
  { term: "Zipf", gloss: "a few hot keys, a long tail", definition: "A popularity pattern where the most read key is read far more than the next, and most keys are read rarely. Higher skew means the hot keys take a bigger share." },
  { term: "LRU", gloss: "evict the key read longest ago", definition: "Least recently used: when the cache is full it throws out the key nobody has asked for in the longest time." },
  { term: "LFU", gloss: "evict the key read least often", definition: "Least frequently used: when the cache is full it throws out the key with the fewest reads so far. Old counts never fade, so it is slow to notice new favourites." },
  { term: "FIFO", gloss: "evict the key added first", definition: "First in, first out: the cache throws out its oldest entry, however often it is read." },
  { term: "hit rate", gloss: "reads the cache answered", definition: "The share of reads the cache answered itself. The rest, the misses, go on to the database." },
  { term: "eviction", gloss: "a key thrown out to make room", definition: "When a full cache takes a new key, it must throw one out. Which one is the eviction policy's choice." },
  { term: "warm-up", gloss: "the start, while the cache fills", definition: "An empty cache misses everything at first, so the first half of the run fills it and is not scored." },
  { term: "memtable", gloss: "recent writes held in memory", definition: "An in-memory sorted table that takes every write. When it is full it is written to disk as an SSTable." },
  { term: "SSTable", gloss: "a sorted file on disk, never changed", definition: "Sorted string table: a file of keys in order, written once and never edited. Newer files hide older values for the same key." },
  { term: "compaction", gloss: "merging files in the background", definition: "Merging several SSTables into one, dropping overwritten and deleted values, so reads check fewer files." },
  { term: "write amplification", gloss: "bytes written to disk per byte you wrote", definition: "How many bytes the engine writes to disk for each byte the application writes. Flushes and every merge count again." },
  { term: "bloom filter", gloss: "a quick “definitely not here” check", definition: "A small bit array per SSTable that says a key is definitely absent, or maybe present. A no saves a disk read; a wrong maybe costs one." },
  { term: "index", gloss: "a second copy kept in order", definition: "A copy of some columns, sorted, with a pointer back to each row, so a lookup reads a few pages instead of the whole table." },
  { term: "Seq Scan", gloss: "read every row", definition: "Postgres reads the whole table, page by page, and keeps the rows that match." },
  { term: "page", gloss: "an 8 kB block of the table", definition: "Postgres reads and writes 8 kB pages. Pages touched is a fair measure of the work a query did." },
];

const BY = new Map(LAB_TERMS.map((t) => [t.term.toLowerCase(), t]));
export const termOf = (name: string): LabTerm | null => BY.get(name.toLowerCase()) ?? null;
export const glossOf = (name: string): string => termOf(name)?.gloss ?? "";
