# DDIA 1e, chapter 3: Storage and Retrieval

Lesson script for review. Each step has a **Scene** (what the diagram shows, with the scene id lane c3s builds in
`scenes/`), **Text** (2 to 4 short sentences), a **Key idea**, the **Book example** retold in our words, and a
**Ref**. Terms in bold are the entries in `terms.json`. Facts and numbers come from the book; the wording is ours.
Product names, versions and "today" mean the book's 2017 text, not now. Small items (notes, footnotes, asides)
sit in the Book example, marked "From the book".

---

## Section 1: Data structures that power your database

### Step 1.1: The simplest database is two shell functions

**Scene.** `append-log` (S1), opening. A shell prompt beside one long file strip of byte cells. Two `db_set` calls add two lines to the end of the strip; a `db_get 42` sends a read head from byte 0 to the end, keeping the last match. A second `db_set 42` adds a third line and the old one greys out but stays.

**Text.** The book's smallest database example does both with two bash functions over one text file. Writing appends a key,value line to the end; reading greps for the key and takes the last line that matches. Writes are fast, but every read scans the whole file.

**Key idea.** Appending to a file is about as cheap as a write can be, but finding a key in an unindexed file costs time in proportion to its size, O(n).

**Book example.** `db_set` appends a line; `db_get` greps for lines that start with the key, strips the key off and uses `tail -n 1` so the newest value wins. The sample session stores key 123456 with a London value (the values are JSON documents) (Big Ben, London Eye) and key 42 with a San Francisco value (Golden Gate Bridge). Setting 42 again (now the Exploratorium) leaves three lines in the file; the old line for 42 is still there. Many real databases also keep such a **log** inside, but they must deal with concurrency, reclaiming space so the log does not grow forever, errors and half-written records. Double the records and `db_get` takes twice as long. From the chapter opening: a database has two jobs, keeping the data it is handed and giving it back when asked. Chapter 2 looked at the data from the developer's side; this chapter takes the database's side, because to pick and tune an engine from the many on offer you need a rough picture of what it does inside. Two splits run through it: engines for transactions versus engines for analytics, and, among the familiar engines, log-structured versus page-oriented ones such as B-trees. From the chapter opening: a German proverb serves as epigraph, to the effect that keeping things in order is for those too lazy to search. From the book: here "log" means any append-only sequence of records, perhaps binary and meant only for programs, not a human-readable application log.

**Ref.** DDIA 1e, ch. 3, Data Structures That Power Your Database.

### Step 1.2: An index trades write speed for read speed

**Scene.** `append-log` (S1), second pass. A signpost card floats above the file strip and points into it. A write now has two jobs to do (append, then update the card), while a read jumps instead of scanning.

**Text.** An **index** is extra data kept beside the primary data, acting as a signpost to where things are. It is derived from the data, so adding or dropping one changes how fast queries run but never what they return. The catch is that every write must also update every index. Nothing beats a plain append for writing, so each index makes writes slower.

**Key idea.** Well-chosen indexes speed up reads, every index slows writes, so you choose them from the queries you expect.

**Book example.** Looking up the same data in several ways can need several indexes. Because each one costs something on every write, databases do not index everything by default. The application developer or database administrator picks the indexes that suit the application's usual queries, getting the most benefit for the least overhead.

**Ref.** DDIA 1e, ch. 3, Data Structures That Power Your Database.

---

## Section 2: Hash indexes

### Step 2.1: A hash map of byte offsets

**Scene.** `append-log` (S1), with the map. A small in-memory hash map card appears above the strip: 123456 → 0, 42 → 64. `db_get 42` becomes one jump to byte 64. A counter compares bytes scanned with and without the map as the file doubles.

**Text.** Start with key-value data: most languages already ship a hash-map dictionary, so why not use one to index data on disk? Keep an in-memory hash map from each key to the byte offset of its latest value in the data file. On a write, append the record and update the offset; on a read, look up the offset, seek there and read. This is essentially what Bitcask does.

**Key idea.** A **hash index** turns a full-file scan into one seek, as long as every key fits in RAM.

**Book example.** In Fig 3-1, key 123456 sits at byte offset 0 and key 42 at offset 64. Bitcask, Riak's default storage engine as of the 2017 text, gives fast reads and writes provided all keys fit in memory. Values may be far bigger than memory, since one disk seek loads a value, and none at all if that part of the file is already in the filesystem cache. The design suits workloads with frequent updates to a modest number of keys. The book's case is a cat video: the URL is the key and the number of plays is the value, bumped every time someone presses play.

**Ref.** DDIA 1e, ch. 3, Hash Indexes.

### Step 2.2: Segments and compaction

**Scene.** `compaction` (S2). Play events for cat videos stream into segment 1, which seals at a fixed size; writes move to segment 2. Compaction squeezes segment 1 down to the newest count per video. A background machine merges segments 1 and 2 into a new file while reads carry on from the old ones, then switches over and the old files fade.

**Text.** An append-only log would grow until the disk filled. So the log is split into **segments**: once a segment reaches a set size it is closed and writes go to a new file. **Compaction** then throws away duplicate keys in a segment, keeping only each key's latest value. Because compaction often shrinks segments a lot, several can be merged in the same pass, into a new file, in the background.

**Key idea.** Segments are never changed once written; merging writes a new file, and reads switch to it only when it is complete.

**Book example.** Fig 3-2's segment holds mew 1078 through 1082, purr 2103 through 2108 and yawn 511; compacted, it is just yawn 511, mew 1082 and purr 2108. In Fig 3-3 a second segment adds scratch 252 and takes mew to 1087 and purr to 2114, and the merged output is yawn 511, scratch 252, mew 1087, purr 2114. Because segments are immutable, a background thread can merge them while reads and writes continue on the old files. Each segment has its own hash map: a read checks the newest segment's map, then the next older, and so on. Merging keeps the number of segments, and so the number of maps to check, small.

**Ref.** DDIA 1e, ch. 3, Hash Indexes.

### Step 2.3: Deletes, crashes, partial writes, concurrency

**Scene.** `compaction` (S2), toggles. Deleting "scratch" appends a tombstone, and the next merge drops every earlier scratch record. Then a crash wipes the hash maps: rebuilding by scanning every segment is slow, loading Bitcask's saved snapshots is quick. A record torn mid-append fails its checksum and is skipped.

**Text.** A real engine has more to handle than the sketch. Deleting a key means appending a special deletion record, a **tombstone**, which tells merging to discard the key's older values. On restart the in-memory maps are gone, so they must be rebuilt. Half-written records and several threads also need a plan.

**Key idea.** Append-only storage makes each of these problems easier, but none of them goes away.

**Book example.** File format: a binary format that writes a record's length in bytes and then the raw bytes beats CSV, because nothing needs escaping. Crash recovery: rebuilding each segment's map by reading the whole segment works but is slow for big segments, so Bitcask keeps a snapshot of each segment's map on disk to load instead. Partial writes: a crash can happen halfway through appending, and Bitcask's checksums let such corrupted records be spotted and ignored. Concurrency: since writes are appended in strict order, a common choice is a single writer thread, while immutable segments can be read by many threads at once.

**Ref.** DDIA 1e, ch. 3, Hash Indexes.

### Step 2.4: Why append-only, and where hash indexes stop

**Scene.** `compaction` (S2), closing. Two disks side by side: one appending sequentially, one overwriting in place with the head jumping around. Then the hash map card overflows its memory tray, and a query for kitty00000 to kitty99999 turns into a long queue of separate lookups.

**Text.** At first an append-only log looks wasteful: why not overwrite the old value where it sits? Appending wins because appends and merges are sequential writes, which are much faster than random writes on spinning disks and somewhat better on SSDs too. Crash recovery and concurrency get simpler, and merging stops the files fragmenting. But a hash index has two hard limits: the map must fit in memory, and it cannot do range queries well.

**Key idea.** Append-only logs suit writes well, but a hash index needs all keys in RAM and gives no help with ranges.

**Book example.** With append-only segments, a crash cannot leave a value half old and half new. Keeping a hash map on disk is possible in principle but performs badly: it needs a lot of random I/O, it is costly to grow when full, and hash collisions need fiddly logic. For ranges, listing every key between kitty00000 and kitty99999 means looking each one up separately in the map.

**Ref.** DDIA 1e, ch. 3, Hash Indexes.

---

## Section 3: SSTables and LSM-trees

### Step 3.1: Sorted segments

**Scene.** `sstable` (S3), opening. Three segment trays relabel themselves: their records reorder by key, and each key appears once per tray.

**Text.** Change one rule about segment files: keep the records in each one sorted by key. The book calls this format a Sorted String Table, or **SSTable**. Each key also appears only once in a merged segment, which compaction already ensures. Sorting seems to clash with sequential appends, but it buys three advantages, and the memtable step shows how writes stay sequential.

**Key idea.** Sorting each segment by key is a small change with large benefits for merging, indexing and compression.

**Book example.** The data is still a series of key-value pairs, as in the hash-indexed log, just ordered by key within each segment. The book raises the obvious worry, that sorting would rule out sequential writes, and answers it a few pages later with the in-memory sorted structure (the memtable).

**Ref.** DDIA 1e, ch. 3, SSTables and LSM-Trees.

### Step 3.2: Merging sorted segments

**Scene.** `sstable` (S3). Three sorted input trays (oldest to newest) with a pointer on each. The merge head copies the smallest current key to the output tray and moves on. At handful all three pointers collide, and the value from the newest segment wins.

**Text.** Merging sorted files works like the merge step of mergesort. Read the inputs side by side, copy whichever current key is lowest to the output, and repeat. It needs only one pointer per file, so it works even when the files are bigger than memory. When several inputs hold the same key, the value from the most recent segment is kept.

**Key idea.** Sorted segments merge in one sequential pass, and the newest segment wins on duplicates.

**Book example.** Fig 3-4 merges three segments, with segment 3 the newest. The output reads handbag 8786, handcuffs 2729, handful 44662, handicap 70836, handiwork 45521, handkerchief 20952, handlebars 3869, handoff 5741, handprinted 33632. Segments cover successive stretches of time, assuming adjacent ones are merged, so a newer segment's value always postdates an older one's. On a clash the newer value wins, and a key found in only one segment, such as handbag, passes straight through.

**Ref.** DDIA 1e, ch. 3, SSTables and LSM-Trees.

### Step 3.3: A sparse index

**Scene.** `sstable` (S3). A sorted file with a small index card above it holding only a few keys: hammock, handbag, handsome, hangout. A lookup for handiwork jumps to handbag and scans forward. Then the file splits into shaded blocks that compress, with each index entry pointing at a block's start.

**Text.** With sorted files, the index no longer needs every key. To find a key, look up the nearest indexed keys either side of it, jump to the lower one and scan. One index entry for every few kilobytes is enough, because a few kilobytes scan very quickly. Since reads scan a short range anyway, records can be grouped into blocks and compressed.

**Key idea.** Sorting lets a **sparse index** stand in for a full one, and lets blocks of records be compressed.

**Book example.** In Fig 3-5 the index holds hammock 100491, handbag 102134, handsome 104667 and hangout 106812. Handiwork is not in the index, but it must lie between handbag and handsome, so the reader jumps to handbag's offset and scans until it finds it. Compressing each block (the shaded part of the figure) saves disk space and I/O bandwidth. From the book (footnote i): if every key and value had one fixed size, binary search over the file would work with no index at all; in practice records usually vary in length, which makes it hard to tell where one ends without an index.

**Ref.** DDIA 1e, ch. 3, SSTables and LSM-Trees.

### Step 3.4: The memtable

**Scene.** `lsm-engine` (S4), opening. Writes arrive in random key order and land in two places: an unsorted append-only log on disk and an in-memory balanced tree, which keeps them sorted. When the tree passes its threshold it freezes and flushes as a new SSTable, a fresh tree takes new writes, and the old log is thrown away. A crash lever shows what the log is for.

**Text.** Keeping data sorted on disk is possible, but keeping it sorted in memory is much easier, using a red-black tree or an AVL tree. So each write goes into an in-memory balanced tree, the **memtable**. When the memtable grows past a threshold, typically a few megabytes, it is written to disk as a new SSTable, which is cheap because it is already sorted. A read checks the memtable, then the on-disk segments from newest to oldest.

**Key idea.** Sort in memory, write sequentially to disk, and keep a log so the memtable survives a crash.

**Book example.** Merging and compaction of the segments run in the background from time to time. While a memtable is being flushed, a new one takes the incoming writes. The weak spot is a crash: writes still in the memtable would be lost. So every write is also appended at once to a separate unsorted log on disk. Its only use is rebuilding the memtable after a crash, and it is discarded once that memtable has been flushed as an SSTable.

**Ref.** DDIA 1e, ch. 3, SSTables and LSM-Trees.

### Step 3.5: LSM-trees and Bloom filters

**Scene.** `lsm-engine` (S4). A read for a key that exists stops at the newest SSTable that holds it. A read for a key that does not exist walks every SSTable to the oldest, possibly one disk read each. Then a Bloom filter gate appears in front of each SSTable, and most of them answer "definitely not here" from memory.

**Text.** This design is what the book calls an **LSM-tree**, after the Log-Structured Merge-Tree, and engines built on merging and compacting sorted files are LSM storage engines. Its weak case is a key that is not there: proving it absent means checking the memtable and every segment back to the oldest. A **Bloom filter**, a compact in-memory structure that approximates a set, can say a key is definitely absent and so skip those disk reads.

**Key idea.** LSM engines make writes sequential; Bloom filters spare many missing-key lookups a disk read per segment.

**Book example.** As of the 2017 text, this is essentially how LevelDB and RocksDB work, key-value engine libraries built to be embedded in other software; LevelDB can be used in Riak instead of Bitcask. Cassandra and HBase use similar engines, both inspired by Google's Bigtable paper, which introduced the terms SSTable and memtable. Patrick O'Neil and colleagues first described the structure under the name Log-Structured Merge-Tree, which drew on earlier log-structured filesystems. Lucene, the indexing engine for full-text search in Elasticsearch and Solr, keeps its term dictionary in a similar way: the key is a word (a term), the value lists the IDs of every document that contains it (the postings list), held in SSTable-like sorted files merged in the background. Without a Bloom filter, an absent-key lookup may need a disk read for every segment.

**Ref.** DDIA 1e, ch. 3, SSTables and LSM-Trees.

### Step 3.6: Compaction strategies

**Scene.** `lsm-engine` (S4), toggle. Size-tiered: newer, smaller SSTables roll into older, larger ones. Levelled: the key range splits into small SSTables that move down into separate levels a little at a time. A background merge keeps running beside the reads.

**Text.** Engines differ in how they decide when and what to merge. The two most common choices are **size-tiered compaction** and **levelled compaction**. The book says only a little about each: levelled compaction proceeds more incrementally and uses less disk space. Either way, the idea of a cascade of SSTables merged in the background is simple and works well.

**Key idea.** LSM-trees keep working when data far exceeds memory, handle range queries because data is sorted, and sustain high write throughput because disk writes are sequential.

**Book example.** Size-tiered: the newer, smaller tables keep getting folded into the older, bigger ones. Levelled: the key space is cut into smaller tables, and older data sits in levels of its own. As of the 2017 text, LevelDB and RocksDB use levelled compaction (hence LevelDB's name), HBase is size-tiered, and Cassandra offers either. The book adds that there are many subtle details in practice. It gives no level size ratios and no per-strategy read or write figures.

**Ref.** DDIA 1e, ch. 3, SSTables and LSM-Trees.

---

## Section 4: B-trees

### Step 4.1: Fixed-size pages

**Scene.** `btree` (S5), opening. A tree of 4 KB page tiles: a root, interior pages and leaves, with child references drawn as pipes. Next to it, a strip of disk blocks the same size as the tiles.

**Text.** Log-structured indexes were gaining ground in 2017, but the **B-tree** was still the most widely used index. Like SSTables, B-trees keep keys sorted, which makes lookups and range queries efficient. Unlike them, they break the database into fixed-size **pages**, traditionally 4 KB, and each read or write moves a whole page. Each page has an address, so pages can point to other pages, like pointers on disk, and form a tree.

**Key idea.** B-trees mirror the hardware: disks are laid out in fixed-size blocks, and so are B-tree pages.

**Book example.** B-trees appeared in 1970 and were already called "ubiquitous" in a survey less than ten years later. As of the 2017 text they were the standard index in almost all relational databases and in many non-relational ones. Log-structured engines use variable-size segments, usually several megabytes or more, always written sequentially; B-tree pages are fixed-size blocks, sometimes bigger than 4 KB.

**Ref.** DDIA 1e, ch. 3, B-Trees.

### Step 4.2: A lookup

**Scene.** `btree` (S5). A lookup for user_id 251 starts at the root, follows the pipe between 200 and 300, then the one between 250 and 270, and lands on a leaf holding 250 to 254. A page counter ticks once per page.

**Text.** Every lookup starts at the root page. A page holds keys and references to child pages, and each child covers a continuous range of keys, with the keys between references marking the boundaries. Follow the right reference down, level by level, until you reach a leaf page, which holds the values or references to where they are. The number of child references in one page is the **branching factor**.

**Key idea.** A lookup reads one page per level, following key boundaries from the root to a leaf.

**Book example.** In Fig 3-6 the root has boundaries 100, 200, 300, 400 and 500, so six child ranges, from keys below 100 to keys of 500 and above. Looking up 251 follows the reference between 200 and 300 to a page with 210, 230, 250, 270 and 290, then the reference between 250 and 270 to a leaf holding 250, 251, 252, 253 and 254. The figure also shows a sibling page with 111, 135, 152, 169 and 190. The figure's branching factor is six; in practice it is typically several hundred, depending on how much space the references and range boundaries need.

**Ref.** DDIA 1e, ch. 3, B-Trees.

### Step 4.3: Updates, inserts and a page split

**Scene.** `btree` (S5). Updating 251 rewrites its leaf in place; the pipes do not move. Inserting 334 finds the leaf 333 to 342 full: it becomes two pages, each half full, and the parent gains a new boundary, 337. Then a slider raises the branching factor from 6 to 500 and the level counter barely moves while capacity climbs.

**Text.** To update a value, find its leaf, change it and write the page back; references to the page stay valid. To insert, find the page whose range covers the new key and add it there. If the page is full, the page is split in two, each half full, and its parent gets the new boundary. This keeps the tree balanced, so its depth grows only as O(log n).

**Key idea.** Splits keep a B-tree balanced and shallow: most databases fit in three or four levels.

**Book example.** In Fig 3-7 the parent's boundaries are 310, 333 and 345, and one of its leaves already holds 333, 335, 337, 340 and 342. Adding 334 splits it into 333, 334, 335 and 337, 340, 342, and the parent gains boundary 337. The book's number: with 4 KB pages, branching factor 500 and four levels, a tree holds up to 256 TB. The book shows no working for it. Our reconstruction, not the book's: 500 × 500 × 500 × 500 × 4 KB is 256 × 10^12 bytes, so we count "four levels" as four steps of fan-out, and we read a lookup as touching one page per level below a root kept in memory. From the book (footnote ii): inserting into a B-tree is fairly intuitive, but deleting while keeping the tree balanced is more involved.

**Ref.** DDIA 1e, ch. 3, B-Trees.

### Step 4.4: Crash safety: the WAL and latches

**Scene.** `btree-crash` (S6). The split from the last step replays as three page writes: two halves and the parent. A crash lever is pulled after the first write and an orphan page floats loose. Rewind with a **write-ahead log** ribbon: each change is appended there first, and after restart it replays to a consistent tree. Two thread avatars: one reads mid-split and sees a half-built tree, then latches appear and it waits.

**Text.** A B-tree's basic write overwrites a page in place, at the same location, so references to it stay valid. That is the opposite of an LSM-tree, which only appends to files and deletes whole files. Some operations overwrite several pages, and a crash part-way can corrupt the index. So B-tree implementations commonly add a **write-ahead log** and guard their structures with **latches**.

**Key idea.** Overwriting pages in place is not atomic across pages, so B-trees need a log for crashes and latches for threads.

**Book example.** On a spinning disk an overwrite means moving the head, waiting for the right spot on the platter to come round, and writing the sector; on an SSD it is more complicated, because a fairly large block of the chip must be erased and rewritten at once. A split writes both halves and the parent, and a crash mid-way can leave, for example, an orphan page that no parent points to. The write-ahead log (also called a redo log) is an append-only file that receives every B-tree change before it is applied to the pages themselves, and after a crash it brings the tree back to a consistent state. With several threads, a reader could see the tree in an inconsistent state, so its structures are protected by latches, which are lightweight locks. Log-structured engines are simpler here: they merge in the background without disturbing queries and swap old segments for new ones atomically from time to time.

**Ref.** DDIA 1e, ch. 3, B-Trees.

### Step 4.5: B-tree optimisations

**Scene.** `btree-crash` (S6), toggles. Copy-on-write: the changed page goes to a new location and new versions of its parents point to it. Then on `btree` (S5): interior keys shorten so more fit per page and one level disappears, and leaf sibling pointers light up for a range scan that never climbs back to a parent.

**Text.** B-trees have collected many refinements over the years. Some databases avoid overwriting pages and keeping a WAL by using copy-on-write instead. Interior pages can store shortened keys, since they only need to separate ranges, which packs more keys per page. Leaves can also be laid out in key order on disk and linked to their neighbours.

**Key idea.** Each optimisation targets one cost: copy-on-write replaces the WAL, short keys raise fan-out, and leaf order and sibling links speed up scans.

**Book example.** In LMDB (as of the 2017 text) a modified page is written somewhere new and new versions of the parent pages are made to point to it; this also helps concurrency control, as chapter 7 on snapshot isolation shows. Shorter interior keys raise the branching factor and so reduce the number of levels. Pages can sit anywhere on disk, so a long range scan in key order may need a disk seek for every page; many B-tree implementations therefore try to keep leaves in sequential order on disk, which is hard to keep up as the tree grows, while LSM-trees find it easier because merging rewrites large segments in one go. Sibling pointers let a scan move from leaf to leaf without going back up to the parents. Fractal trees are B-tree variants that borrow some log-structured ideas to cut disk seeks, and have nothing to do with fractals. From the book (footnote iii): the shortened-key variant is sometimes called a B+ tree, but the optimisation is so common that it is often not distinguished from other B-tree variants.

**Ref.** DDIA 1e, ch. 3, B-Trees.

---

## Section 5: Comparing B-trees and LSM-trees

### Step 5.1: Write amplification

**Scene.** `btree-vs-lsm` (S7), opening. Two engines take the same write stream. On the B-tree side, one small update writes a WAL record and then a whole 4 KB page, with a dashed second page write labelled "some engines". On the LSM side, a log record now and later a share of a memtable flush, then compaction rewrites the same bytes again. A bytes-written meter climbs on both.

**Text.** B-trees are the more mature implementations, but LSM-trees have interesting performance traits of their own. A rule of thumb says LSM-trees are typically faster for writes and B-trees are thought to be faster at reading. Neither writes each byte only once: one write to the database can turn into several writes to disk over the data's lifetime, which is called **write amplification**. In a write-heavy application, every extra byte written takes disk bandwidth from new writes.

**Key idea.** Both engines rewrite data, and the cost matters most when disk write bandwidth is the bottleneck.

**Book example.** Reads may be slower on LSM-trees because they can have to check more than one structure, including SSTables at various points in compaction. Benchmarks, though, are often inconclusive and sensitive to the details of the workload, so the book's advice is to test with your own. A B-tree writes each item of data at least twice: to the write-ahead log, then to the page, and again if pages split; it writes a whole page even when only a few bytes changed. Some engines even overwrite the same page twice to avoid ending up with a partly updated page after a power failure. LSM engines also rewrite data several times through repeated compaction and merging. Write amplification is a particular concern on SSDs, since each block survives only so many overwrites.

**Ref.** DDIA 1e, ch. 3, Comparing B-Trees and LSM-Trees.

### Step 5.2: Where LSM-trees win

**Scene.** `btree-vs-lsm` (S7). The write meters run side by side under a write-heavy load. Then a disk fragmentation view: half-full B-tree pages with gaps, beside dense, compressed SSTables. A toggle switches the disk from spinning to SSD and the sequential advantage shrinks, but the compact side still fits more in the same bandwidth.

**Text.** LSM-trees can often sustain higher write throughput than B-trees. Part of the reason is that their write amplification is sometimes lower, depending on configuration and workload. The other part is that they write compact SSTable files sequentially instead of overwriting several pages of a tree. They also tend to compress better and take less disk space.

**Key idea.** LSM-trees often win on write throughput and on size, by the most on spinning disks.

**Book example.** Sequential writing matters most on spinning magnetic disks, where writing in sequence beats writing at random by a wide margin. B-trees leave some disk space unused inside pages, after a split or when a row does not fit an existing page, so some space is lost to fragmentation. LSM-trees rewrite SSTables from time to time and so remove fragmentation, giving lower storage overheads, especially with levelled compaction. On SSDs the firmware in many drives already uses a log-structured approach to turn random writes into sequential ones on the chips, so the engine's write pattern matters less there. Lower write amplification and less fragmentation still help on SSDs, because more compact data leaves room for more reads and writes within the same I/O bandwidth.

**Ref.** DDIA 1e, ch. 3, Comparing B-Trees and LSM-Trees.

### Step 5.3: Where LSM-trees hurt

**Scene.** `btree-vs-lsm` (S7), closing. A bandwidth pipe splits between new writes and compaction, and compaction's share widens as the database grows. A latency histogram: compaction barely moves the LSM's own average, but its high-percentile marker sometimes jumps when a request waits behind a compaction. A misconfigured toggle: the segment count climbs, reads probe more files, the disk fills, and the engine typically does not throttle the incoming writes.

**Text.** Compaction can get in the way of ordinary reads and writes, because a disk has finite resources. Throughput and the average response time are usually barely affected, but response times at high percentiles can sometimes be quite high, while B-trees can be more predictable. If compaction falls behind, unmerged segments pile up until the disk runs out of space. SSTable engines typically do not slow incoming writes when that happens, so you need to monitor for it yourself.

**Key idea.** LSM compaction competes for disk bandwidth; watch it, and test with your own workload.

**Book example.** Even when compaction is done incrementally, a request can end up queued behind a costly compaction on the disk; chapter 1's section on describing performance explains why high percentiles matter. Initial writes (logging and flushing the memtable) and compaction share the disk's write bandwidth: an empty database gives all of it to initial writes, while a bigger one needs more and more for compaction. With fast writes and badly configured compaction, reads also slow down because they must check more segment files. A B-tree has an advantage in keeping each key in exactly one place, while an LSM engine may hold copies of a key in several segments. That suits strong transactional semantics: many relational databases isolate transactions with locks on ranges of keys, which can be attached directly to the tree (chapter 7). B-trees are deeply built into databases and do well on many workloads, so they are unlikely to disappear any time soon, while log-structured indexes are increasingly popular in new datastores. There is no quick rule for which suits a given use case.

**Ref.** DDIA 1e, ch. 3, Comparing B-Trees and LSM-Trees.

---

## Section 6: Other indexing structures

### Step 6.1: Secondary indexes

**Scene.** `index-shapes` (S8), opening. A table of rows with a primary-key index plugged in like a cartridge. A second cartridge, a secondary index on user_id, holds repeated keys: first as one key pointing at a list of row IDs, then as each key made unique by appending a row ID.

**Text.** The indexes so far work like a **primary key** index: the key identifies exactly one row, document or vertex. A **secondary index** is an extra index on another column, often essential for efficient joins. Its keys need not be unique, so many rows can share one. A secondary index can be built as a B-tree or as a log-structured index.

**Key idea.** A secondary index is the same structure with non-unique keys.

**Book example.** Other records can refer to a row by its primary key, and the primary key index resolves those references. In relational databases, `CREATE INDEX` adds a secondary index, and one table can have several. The book's example is an index on the user_id columns of the tables in Fig 2-1, which finds all rows belonging to the same user. Duplicate keys are handled in one of two ways: the index value lists every matching row identifier (much like a full-text postings list), or a row identifier is tacked onto each key so that no two keys are equal.

**Ref.** DDIA 1e, ch. 3, Other Indexing Structures.

### Step 6.2: Where the row lives: heap file, clustered, covering

**Scene.** `index-shapes` (S8). A query goes through the index and then hops to a **heap file** tray to fetch the row, and a hop counter ticks. A row grows and moves: either every index is repointed, or a forwarding pointer is left behind. Then the row moves inside the index (clustered), and a covering index answers a query with no hop at all.

**Text.** The value in an index entry can be the row itself or a reference to a row stored elsewhere, in a **heap file**. A heap file avoids duplicating data when there are several secondary indexes. When the extra hop costs too much on reads, the row can be stored inside the index, which is a **clustered index**. A **covering index** sits between the two, keeping only some of the table's columns in the index.

**Key idea.** Copying data into an index saves a hop on reads but costs storage, write work and transactional effort.

**Book example.** A heap file keeps rows in no set order. The file may be append-only, or it may track deleted rows so that new data can reuse their space. Updating a value without changing its key is easy if the new value is no bigger, since it can be overwritten in place; if it is bigger, it may have to move, and then all the indexes must be updated or a forwarding pointer left at the old spot. As of the 2017 text, MySQL's InnoDB engine always clusters the primary key and its secondary indexes point at the primary key, not at a spot in a heap, while SQL Server lets you choose one clustered index per table. A covering index is also called an index with included columns; a query answered by the index alone is said to be covered. Clustered and covering indexes both duplicate data, and the database must work harder so that transactions do not see the copies disagree.

**Ref.** DDIA 1e, ch. 3, Other Indexing Structures.

### Step 6.3: Indexes on more than one column

**Scene.** `index-shapes` (S8). A phone book indexed by (lastname, firstname): a surname search goes straight to the page, a first-name search falls through to a full scan. Then a map of restaurants: a latitude-only index lights a whole horizontal band, while a two-dimensional index lights only the visible rectangle.

**Text.** A **concatenated index** joins several fields into one key, in a declared order. It answers queries on the first field, or the first and second together, but not on the second alone. A map query needs both latitude and longitude ranges at once, which needs a **multi-dimensional index**. Spatial indexes such as R-trees are the common answer.

**Key idea.** One-column and concatenated indexes give a band, not a box; a box needs a multi-dimensional index.

**Book example.** The concatenated index works like an old paper phone book sorted by (lastname, firstname): it finds everyone with a surname, or one surname and first name pair, but is useless for finding everyone called by one first name. The restaurant map sends a two-dimensional range query, latitude between 51.4946 and 51.5079 and longitude between -0.1162 and -0.1004 (our note: that is central London; the book does not say so). A B-tree or LSM index on one column can return every restaurant in a band of latitude at any longitude, or in a band of longitude from pole to pole, but not both at once. One option is to map the two coordinates to one number with a space-filling curve and use an ordinary B-tree; more often a specialised spatial index such as an R-tree is used, and PostGIS builds R-trees on PostgreSQL's Generalized Search Tree. The idea is not only for maps: a three-dimensional (red, green, blue) index can find products in a range of colours, and a two-dimensional (date, temperature) index can find all 2013 weather observations between 25 and 30 °C. A one-column index there would scan all of 2013 and then filter by temperature, or the reverse. HyperDex uses this kind of index.

**Ref.** DDIA 1e, ch. 3, Other Indexing Structures.

### Step 6.4: Full-text search and fuzzy indexes

**Scene.** `index-shapes` (S8), closing. A search box takes a misspelt word. An exact-key index returns nothing; a fuzzy index walks a small automaton over the key's letters and finds words one edit away.

**Text.** Every index so far needs the exact key, or a range of sorted keys. None of them can find similar keys, such as a misspelt word. Full-text search engines go further: they expand synonyms, ignore grammatical variants, find words close to each other in a document, and use other linguistic analysis. Lucene can also find words that lie within some **edit distance** of the query.

**Key idea.** Fuzzy search needs different indexes from exact-key lookups.

**Book example.** At edit distance 1, the words differ by one added, dropped or replaced letter. Lucene's term dictionary is stored in SSTable-like files, but its in-memory index differs from LevelDB's sparse sample of keys: it is a finite state automaton built from the keys' letters, similar to a trie. That automaton can be turned into a Levenshtein automaton, which searches efficiently for words within a given edit distance. Other fuzzy-search techniques lead towards document classification and machine learning.

**Ref.** DDIA 1e, ch. 3, Other Indexing Structures.

### Step 6.5: Keeping everything in memory

**Scene.** `in-memory` (S9). A RAM slab holds the whole dataset and answers every read; a disk below only collects an append-only log and periodic snapshots. Power is pulled and the dataset reloads from snapshot plus log, or from a replica. Beside it, a disk engine with ample RAM may never need to read its disk, but still spends time encoding structures for disk. Last, cold records get evicted to disk while the index stays in RAM.

**Text.** Every structure so far exists to work around disks, which are awkward to lay data out on but are durable and cheaper per gigabyte than RAM. As RAM gets cheaper, many datasets fit entirely in memory, perhaps across several machines, which has led to **in-memory databases**. Some are caches that may lose data on restart; others aim for durability. Their speed comes mainly from not having to encode in-memory structures into a disk format, not from avoiding disk reads.

**Key idea.** "In-memory" means reads are served from RAM and disk-format encoding is skipped, even when a disk is kept for durability.

**Book example.** Memcached and similar key-value caches accept losing data when a machine restarts. Durable in-memory databases use special hardware such as battery-powered RAM, a log of changes on disk, periodic snapshots to disk, or replication to other machines, and reload from disk or a replica on restart. They still count as in-memory because the disk is just an append-only durability log, and its files on disk are also easy to back up, inspect and analyse with outside tools. As of the 2017 text, VoltDB, MemSQL and Oracle TimesTen are relational in-memory databases whose vendors claim big speed-ups from dropping on-disk overheads; RAMCloud is an open source durable in-memory key-value store, log-structured in memory and on disk; Redis and Couchbase give weak durability by writing to disk asynchronously. A disk-based engine with enough memory might never read from disk, because the operating system caches recently used blocks. In-memory databases can also offer data models hard to build with disk indexes: Redis offers priority queues and sets, with a simple implementation because everything is in memory. Recent research suggests an **anti-caching** design could hold more data than memory by evicting the least recently used data to disk and loading it back when needed, like operating system swapping but per record, which is more efficient; the indexes must still fit entirely in memory, as in Bitcask. If non-volatile memory becomes widespread, engines may need further redesign, which the book calls a new area of research.

**Ref.** DDIA 1e, ch. 3, Other Indexing Structures.

---

## Section 7: Transaction processing or analytics?

### Step 7.1: OLTP versus OLAP

**Scene.** `warehouse` (S10), opening. Three OLTP systems hum with many small key lookups and writes from their users. An analyst's query sweeps across millions of rows in the sales database, returning one sum, and the small requests around it slow down.

**Text.** Early database writes matched commercial transactions such as a sale or a salary payment, and the word stuck even where no money changes hands. Applications built on that pattern look up a few records by key and insert or update records from user input, which is **online transaction processing** (OLTP). Analytics looks different: a query usually scans a huge number of records, reads a few columns from each, and returns aggregates. That pattern was named **online analytic processing** (OLAP).

**Key idea.** OLTP finds a few records by key; OLAP aggregates over very many.

**Book example.** Here a transaction just means several reads and writes treated as one logical unit. Blog comments, moves in a game and address-book contacts all follow the business pattern, and because these applications are interactive the pattern became known as OLTP. Analytic queries from the book, over a sales table: each store's January revenue; the extra bananas sold in the most recent promotion compared with a normal week; the baby-food brand most often bought alongside brand X nappies (the book says diapers). Analysts write such queries for business intelligence reports. At first the same databases served both kinds of work, and SQL suits both; from the late 1980s and early 1990s, companies began moving analytics into a separate database. Table 3-1 compares the two: OLTP mainly reads a small number of records fetched by key, OLAP aggregates over large numbers; OLTP writes are random-access and low-latency from user input, OLAP's arrive by bulk import (ETL) or an event stream; OLTP serves end users through a web application, OLAP internal analysts supporting decisions; OLTP holds the latest state of the data, OLAP a history of events; OLTP datasets run from gigabytes to terabytes, OLAP from terabytes to petabytes. The line between the two is not always clear-cut. From the book: transaction processing need not mean ACID; it only means clients get low-latency reads and writes, unlike batch jobs that run periodically, such as once a day (ACID is chapter 7, batch processing chapter 10). From the book (footnote iv): nobody is quite sure what "online" means in OLAP; the likely sense is that analysts explore interactively instead of only running fixed reports.

**Ref.** DDIA 1e, ch. 3, Transaction Processing or Analytics?

### Step 7.2: The data warehouse

**Scene.** `warehouse` (S10). The customer's ecommerce site, the warehouse worker's stock-keeping app and the truck driver's route planner each have their own database. Conveyor belts extract from each one, transform the data and load it into a separate warehouse, where a business analyst queries freely without touching the OLTP systems.

**Text.** A **data warehouse** is a separate database just for analytics. It holds a read-only copy of the data from all the company's OLTP systems, which analysts can query without hurting transactions. Data gets there by **Extract-Transform-Load** (ETL).

**Key idea.** Keep analytic scans off the OLTP databases by copying the data into a warehouse built for analysis.

**Book example.** A large company may run dozens of transaction systems: the customer website, point of sale in its shops, warehouse inventory, vehicle routing, suppliers, staff. Each is complex, has its own team and runs largely on its own. The usual expectation is that they stay highly available and answer transactions quickly, so their administrators are reluctant to let analysts run ad hoc queries that scan large parts of the data and slow concurrent transactions. ETL pulls data out of each system (by a periodic dump or a continuous stream of updates), transforms it into an analysis-friendly schema, cleans it up and loads it into the warehouse. As of the 2017 text, nearly all large enterprises had one; small companies seldom did, probably because they had few OLTP systems and little data, small enough to query in a conventional SQL database or even a spreadsheet. The indexes in the first half of the chapter suit OLTP but answer analytic queries poorly, so the rest of the chapter turns to engines built for analytics. Warehouses are usually relational, since SQL suits analytics and many graphical tools generate SQL for drill-down and for slicing and dicing. The SQL looks the same but the internals differ greatly, and, as of the 2017 text, vendors increasingly specialise in one workload; Microsoft SQL Server and SAP HANA support both in one product but are becoming separate engines behind a shared SQL interface. As of the 2017 text, Teradata, Vertica, SAP HANA and ParAccel sell warehouses under costly commercial licences, and Amazon RedShift is ParAccel run as a hosted service. Newer open source SQL-on-Hadoop projects, young but aiming to compete, include Apache Drill, Apache Hive and Apache Tajo, Spark SQL, Cloudera Impala and Facebook Presto, some of them based on ideas from Google's Dremel.

**Ref.** DDIA 1e, ch. 3, Data Warehousing.

### Step 7.3: Stars and snowflakes

**Scene.** `warehouse` (S10). A sale lands as one row in fact_sales at the centre of a star; its foreign keys light up rays to dim_product 31, dim_store 3 and dim_date 140102; its promotion and customer keys are NULL. The next rows add the other rays: promotion 19, the Aquarium deal, and customer 191, Bob. A toggle turns star into snowflake: dim_product sprouts separate brand and category tables.

**Text.** Analytics has far less variety of data models than transaction processing. Many warehouses use a formulaic style called a **star schema**, also known as dimensional modelling. At its centre is a **fact table**, where each row is one event, such as a customer buying a product. Other columns point to **dimension tables**, which give each event its context: who, what, where, when, how and why.

**Key idea.** A star schema puts events in one huge fact table and their context in smaller dimension tables around it.

**Book example.** The book's example is a grocery retailer (Fig 3-9). fact_sales has columns date_key, product_sk, store_sk, promotion_sk, customer_sk, quantity, net_price and discount_price; one of its rows is a sale on 140102 of product 31 at store 3, quantity 1, net price 2.49, with no promotion and no known customer. In later rows, promotion 19 is the Aquarium deal and customer 191 is Bob; 140102 is a Thursday, not a holiday. dim_product lists 30 Bananas (Freshmax, Fresh fruit), 31 Fish food (Aquatech, Pet supplies) and 32 Croissant (Dealicious, Bakery), with SKU, description, brand, category, fat content and package size. dim_store has 1 Seattle WA, 2 San Francisco CA and 3 Palo Alto CA; dim_customer has Alice, Bob and Cecil; dim_promotion includes the New Year sale, an Aquarium deal and a Coffee & cake bundle. dim_date runs from 140101, Wednesday 1 January 2014, a holiday, to 140102 and 140103. Keeping the date as a dimension lets it carry extra facts such as public holidays, so queries can compare holiday and non-holiday sales. Some fact columns are attributes, such as the price paid and the cost from the supplier, so the profit margin can be worked out. Buying several products at once gives one fact row per product. Recording single events keeps analysis flexible but makes fact tables huge: as of the 2017 text, Apple, Walmart or eBay might hold tens of petabytes of transaction history, mostly in fact tables. For website analytics a fact row might be a page view or a click. Drawn out, the dimension tables surround the fact table like the rays of a star; a **snowflake schema** breaks dimensions into sub-dimensions, such as separate brand and category tables referenced from dim_product. Snowflakes are more normalised, but star schemas are often preferred because analysts find them easier to work with. Fact tables often have more than 100 columns, sometimes several hundred, and dimension tables can be wide too: dim_store might record the services each store offers, whether it has an in-store bakery, its floor area, its opening and remodelling dates, and its distance to the closest highway.

**Ref.** DDIA 1e, ch. 3, Stars and Snowflakes: Schemas for Analytics.

---

## Section 8: Column-oriented storage

### Step 8.1: Store each column on its own

**Scene.** `column-store` (S11), opening. Example 3-1 runs against fact_sales laid out by row: every wide row is read and parsed to pick out three values. The slab rotates into separate column files, and only date_key, product_sk and quantity are read; a bytes-read meter drops.

**Text.** Fact tables can hold trillions of rows and petabytes of data, while dimension tables are far smaller. A typical analytic query reads only four or five of a fact table's columns. Most OLTP databases store all of a row's values together, so a query must load and parse whole rows just to use a few values. **Column-oriented storage** keeps each column's values together instead, so a query reads only the columns it uses.

**Key idea.** Store data by column, and analytic queries read only the columns they need.

**Book example.** Example 3-1 asks whether people are more likely to buy fresh fruit or candy on particular days of the week. It joins fact_sales to dim_date and dim_product, keeps 2013 and the two categories, groups by weekday and category, and sums the quantity, using only date_key, product_sk and quantity from fact_sales. A row store with indexes on date_key or product_sk would still load every matching row of 100-plus attributes, parse it and filter it, which can take a long time. In Fig 3-10 eight fact_sales rows become one file per column; product_sk, for example, reads 69, 69, 69, 74, 31, 31, 31, 31 and quantity reads 1, 3, 1, 5, 1, 3, 1, 1. All column files list rows in one shared order, so the 23rd entry of each file belongs to the 23rd row. Document databases also typically store each document as one contiguous sequence of bytes, as in the log of Fig 3-1. From the book: the column layout is easiest to picture with relational data but works for non-relational data too; Parquet is a columnar format with a document data model, based on Google's Dremel.

**Ref.** DDIA 1e, ch. 3, Column-Oriented Storage.

### Step 8.2: Column compression

**Scene.** `column-store` (S11). The product_sk column becomes six bitmaps, one per distinct value, then each bitmap shrinks to a few run lengths. `product_sk IN (30, 68, 69)` ORs three ribbons together; `product_sk = 31 AND store_sk = 3` ANDs two.

**Text.** Column values repeat a lot, which makes them good for compression. Distinct values are usually few compared with rows, so a column can become one bitmap per distinct value, with one bit per row. This is **bitmap encoding**. When most bitmaps are mostly zeros, **run-length encoding** shrinks them further.

**Key idea.** Columns compress well, and their bitmaps turn filters into fast bitwise operations.

**Book example.** A retailer can log billions of sales but only 100,000 distinct products. In Fig 3-11 the product_sk column for 18 rows reads 69, 69, 69, 69, 74, 31, 31, 31, 31, 29, 30, 30, 31, 31, 31, 68, 69, 69, giving bitmaps for 29, 30, 31, 68, 69 and 74. With few distinct values (a country column has about 200) one bit per row is fine; with many, the bitmaps are sparse and are stored as alternating counts of zeros and ones. Product 31's bitmap becomes 5, 4, 3, 3: five zeros, four ones, three zeros, three ones, then zeros to the end. 29 is 9, 1; 30 is 10, 2; 68 is 15, 1; 69 is 0, 4, 12, 2; 74 is 4, 1. `WHERE product_sk IN (30, 68, 69)` loads three bitmaps and ORs them; `product_sk = 31 AND store_sk = 3` (with WHERE in front) ANDs two, which works because the k-th bit of every column's bitmap is the same row k. There are many other compression schemes, which the book leaves to a survey. From the book: Cassandra and HBase have column families, inherited from Bigtable, but calling them column-oriented is misleading. Within a column family they store all of a row's columns together with its row key and do not compress columns, which leaves the Bigtable model mostly row-oriented.

**Ref.** DDIA 1e, ch. 3, Column Compression.

### Step 8.3: Memory bandwidth and vectorised processing

**Scene.** `column-store` (S11). A compressed chunk of one column slides into a small L1 cache box, and a tight loop with no function calls runs over it; a bitwise AND works directly on two compressed chunks.

**Text.** Scanning millions of rows is limited by the bandwidth from disk into memory, and also by the bandwidth from memory into the CPU's cache. Developers of analytic databases also worry about branch mispredictions, bubbles in the CPU pipeline and SIMD instructions. Column layouts help the CPU too, not just the disk. This is **vectorised processing**: operating on whole chunks of compressed column data at a time.

**Key idea.** Columnar, compressed data keeps the CPU busy as well as cutting disk reads.

**Book example.** The engine can loop tightly, with no function calls, over a compressed slice of one column small enough to sit in the CPU's L1 cache, which runs far faster than per-record code full of calls and branches. Compression lets more rows of a column fit into the same L1 cache. The bitwise AND and OR operators from the previous step can work on chunks of compressed column data directly.

**Ref.** DDIA 1e, ch. 3, Column Compression.

### Step 8.4: Sort order

**Scene.** `column-store` (S11). Rows sort by date_key, then product_sk: the date_key column collapses into a few long runs, product_sk into shorter runs, later columns stay jumbled. Sorting each column on its own makes row k fall apart. Then several replicas, each sorted differently, and a query routed to the one that fits.

**Text.** A column store can keep rows in insertion order, so a new row is just an append to each column file. It can also impose a sort order, as SSTables do, and use it as an index. The sort applies to whole rows, even though they are stored by column; sorting each column on its own would lose which values belong to the same row. Sorting also helps compression, most of all for the first sort key.

**Key idea.** Sort whole rows by the columns queries filter on most; a first sort key with few distinct values compresses to almost nothing.

**Book example.** The administrator chooses the sort keys from the most common queries. If many queries ask for a date range such as the last month, making date_key the first sort key lets the engine scan only the rows in that range. product_sk as the second key groups all sales of one product within a day together, which helps queries that filter or group by product in a date range. A first sort key with few distinct values ends up as long runs of repeats, which simple run-length encoding can shrink to a few kilobytes even across billions of rows. The second and third keys are more jumbled and do not compress as well, and columns further down look essentially random; still, sorting the first few columns is a net win. C-Store introduced a twist, adopted by the commercial warehouse Vertica: data is replicated to several machines anyway to survive failures, so each replica can be sorted a different way and each query can use the one that suits it best. This resembles having several secondary indexes in a row store, but a row store keeps each row in one place (a heap file or a clustered index) with indexes pointing to it, while a column store normally has no pointers, just columns of values.

**Ref.** DDIA 1e, ch. 3, Sort Order in Column Storage.

### Step 8.5: Writing to column storage

**Scene.** `column-store` (S11). A new sale arrives. There is no slot to slip it into mid-file; instead it lands in an in-memory sorted store. When enough writes gather, they merge with the column files on disk and new files are written in bulk. A query reads the on-disk columns and the in-memory writes together.

**Text.** Column layout, compression and sorting all make large read-only queries faster, but they make writes harder. An in-place update, as in a B-tree, is impossible with compressed columns. Putting a new row into the middle of a sorted table would probably mean rewriting every column file, consistently, since rows are identified by position. LSM-trees offer the answer.

**Key idea.** Column stores take writes the LSM way: buffer in memory, then merge into new column files in bulk.

**Book example.** Each write lands first in a sorted structure held in memory, and that store can be laid out by row or by column. Once enough have piled up, they are merged with the on-disk column files and the result is written out as new files in one bulk pass; as of the 2017 text, Vertica works essentially this way. A query has to read the on-disk columns and the fresh in-memory writes and put the two together. The query optimiser hides this, so an analyst sees inserts, updates and deletes reflected straight away.

**Ref.** DDIA 1e, ch. 3, Writing to Column-Oriented Storage.

### Step 8.6: Data cubes and materialised views

**Scene.** `warehouse` (S10), closing. A grid of date by product fills cell by cell with sums of net_price; row and column totals appear at the edges. "Total sales per store yesterday" reads one strip of totals. "Share of sales from items over $100" finds no price dimension in the cube and falls back to the raw facts.

**Text.** Warehouse queries often use aggregates like COUNT, SUM, AVG, MIN and MAX. If many queries use the same aggregates, they can be computed once and cached. A **materialised view** is an actual copy of a query's results written to disk, unlike a virtual view, which is only a shorthand expanded when queried. A **data cube**, or OLAP cube, is a special kind: aggregates laid out in a grid, one axis per dimension.

**Key idea.** Precomputed aggregates make some queries very fast, but only for the dimensions they were built on, so keep the raw data too.

**Book example.** A materialised view is a denormalised copy, so it must be updated when the underlying data changes; the database can do that automatically, but writes get more expensive, which is why OLTP databases seldom use them. They make more sense in read-heavy warehouses, though whether they actually speed up reads depends on the case. In Fig 3-12 each cell is the sum of net_price for one date and one product: row 140101 reads 149.60, 31.01, 84.58 and 28.18 for products 32 to 35 and totals 40710.53, and column 32 reads 149.60, 132.18, 196.75 and 178.36 and totals 14967.09. Each cell is the stored answer to a SUM query over one date and one product, and each total answers the same SUM query with one dimension dropped. Summing along a row or column removes one dimension, giving sales per date over all products or per product over all dates. Fig 3-9 has five dimensions (date, product, store, promotion, customer); a five-dimensional hypercube is hard to picture, but each cell still holds the sales for one combination and can be summed along any dimension. The advantage: total sales per store yesterday just reads totals along one dimension instead of scanning millions of rows. The disadvantage: the cube cannot answer what share of sales came from items costing more than $100, because price is not one of its dimensions. So most warehouses keep as much raw data as they can and use cubes only to speed up certain queries. Not every warehouse is a column store, and row-oriented designs are used too, but for ad hoc analytic queries columnar storage can be significantly faster and was quickly gaining popularity.

**Ref.** DDIA 1e, ch. 3, Aggregation: Data Cubes and Materialized Views.

---

## Section 9: Summary

### Step 9.1: Two workloads, two schools of storage

**Scene.** A closing board with two halves. On the OLTP half, many small key lookups, with the log-structured engines on one side and the page-oriented B-tree on the other. On the OLAP half, a few wide scans served by column files.

**Text.** Storage engines fall into two broad groups: those tuned for transaction processing and those tuned for analytics. For OLTP the book sees two schools, log-structured engines that only append and delete files, and update-in-place engines built on B-trees. For analytics, indexes matter much less than encoding data compactly to cut the bytes read from disk. Knowing these internals helps you choose the right tool and read your database's documentation.

**Key idea.** Know your workload: seeks and indexes for OLTP, bandwidth and compact columns for OLAP.

**Book example.** OLTP systems are typically user-facing and may see huge numbers of requests, touch a small number of records per query and find them by key through an index; disk seek time is often the bottleneck. Warehouses serve business analysts, see far fewer queries, but each one scans millions of records, so disk bandwidth rather than seek time is often the bottleneck, and column storage was, as of the 2017 text, an increasingly popular answer. The log-structured school, which never updates a file once written, includes Bitcask, SSTables, LSM-trees, LevelDB, Cassandra, HBase and Lucene. As of the 2017 text it was comparatively recent; its key idea is to turn random-access writes into sequential ones, giving higher write throughput on hard drives and SSDs. The update-in-place school treats the disk as fixed-size pages that get overwritten in place, with B-trees as its main example, used in all major relational databases and many non-relational ones. With this background you can better picture the effect of raising or lowering a tuning parameter and know what the vocabulary in your database's documentation means.

**Ref.** DDIA 1e, ch. 3, Summary.

---

## Coverage check

Outline items (T-numbers in the review outline) to steps. Footnotes and notes appear in the Book example of the step named.

| Items | Steps |
| --- | --- |
| T1–T8 (log note) | 1.1 |
| T9–T10 | 1.2 |
| T11–T14 | 2.1 |
| T15–T17 | 2.2 |
| T18 | 2.3 |
| T19–T20 | 2.4 |
| T21 | 3.1 |
| T22 | 3.2 |
| T23–T25 (footnote i) | 3.3 |
| T26–T27 | 3.4 |
| T28–T31 | 3.5 |
| T32–T33 | 3.6 |
| T34–T36 | 4.1 |
| T37–T38 | 4.2 |
| T39–T42 (footnote ii) | 4.3 |
| T43–T47 | 4.4 |
| T48–T52 (footnote iii) | 4.5 |
| T53–T56 | 5.1 |
| T57–T59 | 5.2 |
| T60–T64 | 5.3 |
| T65–T66 | 6.1 |
| T67–T71 | 6.2 |
| T72–T75 | 6.3 |
| T76–T77 | 6.4 |
| T78–T85 | 6.5 |
| T86–T91 (ACID note, footnote iv) | 7.1 |
| T92–T99 | 7.2 |
| T100–T107 | 7.3 |
| T108–T114 (Parquet note) | 8.1 |
| T115–T120 (column families sidebar) | 8.2 |
| T121 | 8.3 |
| T122–T126 | 8.4 |
| T127–T128 | 8.5 |
| T129–T136 | 8.6 |
| T137–T141 | 9.1 |
