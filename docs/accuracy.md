# The simulator against real software

Measured on 13 December 2026, on Apple M1 Pro, 16 GB of memory, in Docker 29.10.1. To repeat it: `node scripts/calibrate/run.mjs --full`.

## What this run can test

- **Which of two things is faster, and by how much.** Both ran on the same machine, so its speed cancels out.
- **The shape of the slow tail:** how far the slowest requests fall behind the usual one, and how that grows as a box fills up.

It cannot test whether the catalogue's times are right for production. A laptop with everything in memory gives a floor. A figure under a production range neither proves nor disproves that range.

## Ratios between engines

The catalogue and the measurement agree on which is faster in 14 of 18 pairs, counting anything within a quarter as even. A ratio of 4 means the first takes four times as long.

| Pair | Catalogue | Measured | Agree? |
| --- | --- | --- | --- |
| Redis: SET, against GET | 1.2 | 1 | Yes |
| Memcached against Redis: GET | 1 | 1.2 | Yes |
| Memcached against Redis: SET | 1 | 1.2 | Yes |
| Memcached: set, against get | 1.2 | 1 | Yes |
| Postgres: single-row insert, against read by primary key | 4 | 11 | Yes |
| MySQL against Postgres: read by primary key | 1 | 3.2 | No |
| Cassandra against Postgres: read by primary key | 4 | 7.7 | Yes |
| MySQL against Postgres: single-row insert | 1 | 4.9 | No |
| Cassandra against Postgres: single-row insert | 0.25 | 0.63 | Yes |
| MySQL: single-row insert, against read by primary key | 4 | 17 | Yes |
| Cassandra against MySQL: read by primary key | 4 | 2.4 | Yes |
| Cassandra against MySQL: single-row insert | 0.25 | 0.13 | Yes |
| Cassandra: single-partition write, against single-partition read | 0.25 | 0.88 | No |
| OpenSearch: one document indexed, against one-word search | 0.5 | 0.11 | Yes |
| Node: a read, an update, JSON out, against one query, JSON out | 1.6 | 1.4 | Yes |
| Go against Node: one query, JSON out | 0.4 | 0.81 | No |
| Go against Node: a read, an update, JSON out | 0.5 | 0.79 | Yes |
| Go: a read, an update, JSON out, against one query, JSON out | 2 | 1.4 | Yes |

## The slow tail

**On an idle box.** The slowest request in a hundred took 2.4 to 5.9 times as long as the usual one, seen by the client. For an empty request the figure is 2.8 to 6.4, so on an idle box much of the tail is the network, the virtual machine and the load generator, and not the engine. The simulator draws service times whose slowest in a hundred is 6.6 times the usual one.

**As one box fills up.** Postgres point reads over 4 connections. The simulator was given the time a read held its connection at a light load, 0.1 ms, and 4 workers, so this tests the queueing and not the catalogue.

| Requests a second | Busy | p50 simulated | p50 measured | p99 simulated | p99 measured | p99 without the generator's pauses | Empty request, p99 | Harness's share of the p99 gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4,000 | 9% | 0.07 ms | 0.086 ms | 0.46 ms | 0.26 ms | 0.21 ms | 0.15 ms | No gap |
| 12,000 | 27% | 0.071 ms | 0.089 ms | 0.46 ms | 0.26 ms | 0.22 ms | 0.16 ms | No gap |
| 20,000 | 47% | 0.078 ms | 0.097 ms | 0.48 ms | 0.6 ms | 0.38 ms | 0.3 ms | All of it |
| 24,000 | 60% | 0.087 ms | 0.11 ms | 0.5 ms | 1.2 ms | 0.76 ms | 0.37 ms | About 60% or more |
| 28,000 | 72% | 0.1 ms | 0.13 ms | 0.56 ms | 6.2 ms | 5.4 ms | 3.8 ms | About 62% or more |
| 32,000 | 92% | 0.14 ms | 0.8 ms | 0.69 ms | 130 ms | 69 ms | 11 ms | About 47% or more |

Left out: 36,000 a second, 40,000 a second, 48,000 a second. There requests never finished, or empty requests backed up too, so the load generator and the local network had run out and not Postgres.

Up to 27% busy the simulated p99 was the higher one, by 1.8 times. From 47% busy the measured p99 was higher, by 1.3 to 187 times.

How much of that gap is ours is estimated in two ways, and the table gives the larger. One takes out the load generator's own pauses of over half a millisecond and works the same requests through the line again. The other sends empty requests at the same rate, whose tail is all network, virtual machine and generator. Each misses something the other sees, so read the share as a rough floor.

The slow tail here is waiting and not slow work. Across these steps the slowest read in a hundred held its connection for 2.1 to 2.4 times the average, where the simulator's draw gives 4.6. What makes the tail is a short pause somewhere, the line that builds behind it, and the time that line takes to clear. This run cannot say how often a production server pauses.

**The simulator leaves pauses out, by design.** Below a third busy its p99 was the higher one, and above that much of the gap was this test's own doing, so nothing here shows that its p99 is too hopeful. Adding pauses would fail more designs on a guess about how often they happen. Real servers do pause, for garbage collection or a noisy neighbour, so leave room above a p99 the simulator gives for a box that is nearly full.

## What one Kafka partition takes

Every sender waits for its reply before it sends again. The simulator gives a partition 10,000 messages a second, with 20 in flight; with 8 in flight, this one took 37,691. The load generator is one program, so the partition may have had room for more. Against that, this is one broker that keeps no copies, and a cluster with three copies would take fewer from senders that wait.

| Senders | Messages a request | Messages a second |
| --- | --- | --- |
| 1 | 1 | 6,328 |
| 8 | 1 | 37,691 |
| 64 | 1 | 47,224 |
| 8 | 100 | 1,227,500 |

## Times for one operation, on a laptop

A laptop with everything in memory gives a floor. A figure under a production range neither proves nor disproves that range. 13 of 20 operations fell outside, listed here for the Lead; the catalogue is unchanged. The catalogue leaves the network out of these times and charges it to the arrows, except where its source counts a round trip.

| Operation | Catalogue (low–high) | Measured | Client waited, p50 | Direction |
| --- | --- | --- | --- | --- |
| Redis, GET (processor time) | 0.01 ms (0.005–0.05) | 0.014 ms | 0.074 ms | Inside the range on a laptop |
| Redis, SET (processor time) | 0.012 ms (0.005–0.06) | 0.014 ms | 0.076 ms | Inside the range on a laptop |
| Memcached, get (processor time) | 0.01 ms (0.005–0.05) | 0.016 ms | 0.071 ms | Inside the range on a laptop |
| Memcached, set (processor time) | 0.012 ms (0.005–0.06) | 0.016 ms | 0.072 ms | Inside the range on a laptop |
| Redis token bucket, one check (seen by the client) | 0.5 ms (0.2–2) | 0.11 ms | 0.084 ms | Faster than the range on a laptop |
| Postgres, read by primary key (the engine's mean) | 0.5 ms (0.1–2) | 0.017 ms | 0.1 ms | Faster than the range on a laptop |
| Postgres, single-row insert (the engine's mean) | 2 ms (0.5–10) | 0.19 ms | 0.26 ms | Faster than the range on a laptop |
| MySQL, read by primary key (the engine's mean) | 0.5 ms (0.1–2) | 0.055 ms | 0.1 ms | Faster than the range on a laptop |
| MySQL, single-row insert (the engine's mean) | 2 ms (0.5–10) | 0.93 ms | 0.86 ms | Inside the range on a laptop |
| Cassandra, single-partition read (the engine's mean) | 2 ms (0.5–5) | 0.13 ms | 0.28 ms | Faster than the range on a laptop |
| Cassandra, single-partition write (the engine's mean) | 0.5 ms (0.1–2) | 0.12 ms | 0.27 ms | Inside the range on a laptop |
| Kafka, one message stored (seen by the client) | 2 ms (1–10) | 0.2 ms | 0.16 ms | Faster than the range on a laptop |
| OpenSearch, one-word search (the engine's mean) | 10 ms (2–50) | 0.33 ms | 0.65 ms | Faster than the range on a laptop |
| OpenSearch, one document indexed (the engine's mean) | 5 ms (1–20) | 0.036 ms | 1 ms | Faster than the range on a laptop |
| NGINX, one request passed on (processor time) | 0.05 ms (0.02–0.2) | 0.05 ms | 0.16 ms | Inside the range on a laptop |
| Kong, one request passed on, with a key check and a rate limit (processor time) | 1 ms (0.3–5) | 0.28 ms | 0.38 ms | Faster than the range on a laptop |
| Node, one query, JSON out (processor time) | 5 ms (1–20) | 0.12 ms | 0.27 ms | Faster than the range on a laptop |
| Node, a read, an update, JSON out (processor time) | 8 ms (2–30) | 0.17 ms | 0.55 ms | Faster than the range on a laptop |
| Go, one query, JSON out (processor time) | 2 ms (0.5–10) | 0.096 ms | 0.22 ms | Faster than the range on a laptop |
| Go, a read, an update, JSON out (processor time) | 4 ms (1–15) | 0.14 ms | 0.5 ms | Faster than the range on a laptop |

What each catalogue figure rests on, in the words of its source note, and what production has that this run did not:

| Operation | The catalogue's source | Not in this run |
| --- | --- | --- |
| Redis, GET | 70k to 140k GET/s on one connection, single-threaded | larger values and slower commands beside these |
| Redis, SET | SET throughput close to GET | larger values and slower commands beside these |
| Memcached, get | hundreds of thousands of ops/s across threads | larger values |
| Memcached, set | the note gives only a link | larger values |
| Redis token bucket, one check | one Lua script or INCR round trip per request | the network between two machines |
| Postgres, read by primary key | select-only runs: tens of thousands of indexed reads/s on a few cores | data too big for memory, real queries, a flush to a cloud disk and a standby to copy to |
| Postgres, single-row insert | each commit waits for a WAL flush | data too big for memory, real queries, a flush to a cloud disk and a standby to copy to |
| MySQL, read by primary key | indexed point reads from the buffer pool | data too big for memory, real queries, a flush to a cloud disk and a replica to copy to |
| MySQL, single-row insert | flush per commit | data too big for memory, real queries, a flush to a cloud disk and a replica to copy to |
| Cassandra, single-partition read | reads may merge several SSTables | rows spread over several files, data too big for memory, and answers from more than one copy |
| Cassandra, single-partition write | writes append to the commit log and memtable | rows spread over several files, data too big for memory, and answers from more than one copy |
| Kafka, one message stored | produce latency of a few ms with acks=all | the network between two machines, and copies on other brokers |
| OpenSearch, one-word search | same Lucene engine as Elasticsearch | a large index, longer documents, real queries and several shards |
| OpenSearch, one document indexed | the note gives only a link | a large index, longer documents, real queries and several shards |
| NGINX, one request passed on | tens of thousands of proxied requests/s per core | encryption and larger replies |
| Kong, one request passed on, with a key check and a rate limit | low single-digit ms proxy latency with common plugins | encryption and more plugins |
| Node, one query, JSON out | Node.js single-query and fortunes rounds: thousands of requests/s per core | the product's own work |
| Node, a read, an update, JSON out | Node.js update rounds | the product's own work |
| Go, one query, JSON out | Go frameworks, single-query round | the product's own work |
| Go, a read, an update, JSON out | Go frameworks, update round | the product's own work |

## Method

- One engine ran at a time, on its own processor cores. The load came from a second container on the same network.
- The load is open loop. Every request has a time it is due, set in advance, and its latency counts from then, so a slow reply cannot hide the requests queued behind it.
- One operation's time comes from the clock nearest to what the catalogue counts. Some clocks leave part of the work out, so the table above also shows what the client waited in all:
  - Redis: the main thread's processor time, shared over the requests.
  - Memcached: its processor time, shared over the requests.
  - Redis token bucket: a whole round trip, because that is what the catalogue counts.
  - Postgres: `pg_stat_statements`, plus the log's write and flush for an insert. It leaves out reading the request and sending the reply.
  - MySQL: its statement summary, which includes the commit.
  - Cassandra: its running totals for client requests. They leave out reading the request and sending the reply.
  - Kafka: the whole round trip of a produce request, because the catalogue cites what a producer waits. There is one broker, so it never waits for a copy on another, which a real cluster does.
  - OpenSearch: its search and indexing statistics. They leave out parsing the request and flushing the log.
  - NGINX: its processor time, shared over the requests.
  - Kong: its processor time, shared over the requests.
  - Node: its processor time, shared over the requests. The service does nothing but the query, so a real one takes longer.
  - Go: the same service and the same clock as Node.
- This is a laptop, in a virtual machine. Disk flushes in particular are not those of a cloud server.
- The data is small (100,000 short rows or documents) and always in memory, and each operation is the simplest of its kind. Real queries take longer.
- Kafka and Postgres come from later runs the same night, at the same settings. Kafka's first timing was wrong; Postgres was run again to record the load generator's pauses. The tail near full varies a lot from run to run: in the first, Postgres's p99 was 3.8 ms at 27,000 a second and 13 ms at 30,300.
- Images: appdb `postgres:17.5-alpine`, cassandra `cassandra:5.0.4`, go `alpine:3.22.1`, kafka `apache/kafka:4.0.0`, kong `kong:3.9.1`, load `node:22.17.0-alpine`, memcached `memcached:1.6.38-alpine`, mysql `mysql:8.4.5`, nginx `nginx:1.28.0-alpine`, node `node:22.17.0-alpine`, opensearch `opensearchproject/opensearch:3.1.0`, origin `nginx:1.28.0-alpine`, postgres `postgres:17.5-alpine`, redis `redis:8.0.3-alpine`.
