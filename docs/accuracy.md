# The simulator against real software

Measured on 13 December 2026, on Apple M1 Pro, 16 GB of memory, in Docker 29.10.1. Images: appdb `postgres:17.5-alpine`, cassandra `cassandra:5.0.4`, go `alpine:3.22.1`, kafka `apache/kafka:4.0.0`, kong `kong:3.9.1`, load `node:22.17.0-alpine`, memcached `memcached:1.6.38-alpine`, mysql `mysql:8.4.5`, nginx `nginx:1.28.0-alpine`, node `node:22.17.0-alpine`, opensearch `opensearchproject/opensearch:3.1.0`, origin `nginx:1.28.0-alpine`, postgres `postgres:17.5-alpine`, redis `redis:8.0.3-alpine`.
To repeat it: `node scripts/calibrate/run.mjs --full`.

## Method

- One engine ran at a time, on its own processor cores. The load came from a second container on the same network.
- The load is open loop. Every request has a time it is due, set in advance, and its latency counts from then, so a slow reply cannot hide the requests queued behind it.
- One operation's time comes from the clock nearest to what the catalogue counts. Where a clock leaves part of the work out, a figure a little below the range is not proof that the range is wrong:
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
- Kafka was measured in a second run half an hour after the rest, at the same settings: the first run's way of timing it was wrong.

## Service time at a light load

| Operation | Catalogue (low–high) | Measured | Inside the range? |
| --- | --- | --- | --- |
| Redis, GET (processor time) | 0.01 ms (0.005–0.05) | 0.014 ms | Yes |
| Redis, SET (processor time) | 0.012 ms (0.005–0.06) | 0.014 ms | Yes |
| Memcached, get (processor time) | 0.01 ms (0.005–0.05) | 0.016 ms | Yes |
| Memcached, set (processor time) | 0.012 ms (0.005–0.06) | 0.016 ms | Yes |
| Redis token bucket, one check (seen by the client) | 0.5 ms (0.2–2) | 0.11 ms | No |
| Postgres, read by primary key (the engine's mean) | 0.5 ms (0.1–2) | 0.018 ms | No |
| Postgres, single-row insert (the engine's mean) | 2 ms (0.5–10) | 0.18 ms | No |
| MySQL, read by primary key (the engine's mean) | 0.5 ms (0.1–2) | 0.055 ms | No |
| MySQL, single-row insert (the engine's mean) | 2 ms (0.5–10) | 0.93 ms | Yes |
| Cassandra, single-partition read (the engine's mean) | 2 ms (0.5–5) | 0.13 ms | No |
| Cassandra, single-partition write (the engine's mean) | 0.5 ms (0.1–2) | 0.12 ms | Yes |
| Kafka, one message stored (seen by the client) | 2 ms (1–10) | 0.2 ms | No |
| OpenSearch, one-word search (the engine's mean) | 10 ms (2–50) | 0.33 ms | No |
| OpenSearch, one document indexed (the engine's mean) | 5 ms (1–20) | 0.036 ms | No |
| NGINX, one request passed on (processor time) | 0.05 ms (0.02–0.2) | 0.05 ms | Yes |
| Kong, one request passed on, with a key check and a rate limit (processor time) | 1 ms (0.3–5) | 0.28 ms | No |
| Node, one query, JSON out (processor time) | 5 ms (1–20) | 0.12 ms | No |
| Node, a read, an update, JSON out (processor time) | 8 ms (2–30) | 0.17 ms | No |
| Go, one query, JSON out (processor time) | 2 ms (0.5–10) | 0.096 ms | No |
| Go, a read, an update, JSON out (processor time) | 4 ms (1–15) | 0.14 ms | No |

Seen from the client, network included. The empty round trip is the cheapest request the engine accepts, so it shows how much of each figure is not the operation.

| Operation | p50 | p99 | Empty round trip, p50 |
| --- | --- | --- | --- |
| Redis, GET | 0.074 ms | 0.44 ms | 0.069 ms |
| Redis, SET | 0.076 ms | 0.44 ms | 0.069 ms |
| Memcached, get | 0.071 ms | 0.24 ms | 0.067 ms |
| Memcached, set | 0.072 ms | 0.28 ms | 0.067 ms |
| Redis token bucket, one check | 0.084 ms | 0.48 ms | 0.069 ms |
| Postgres, read by primary key | 0.1 ms | 0.36 ms | 0.065 ms |
| Postgres, single-row insert | 0.24 ms | 0.76 ms | 0.065 ms |
| MySQL, read by primary key | 0.1 ms | 0.35 ms | 0.071 ms |
| MySQL, single-row insert | 0.86 ms | 3.2 ms | 0.071 ms |
| Cassandra, single-partition read | 0.28 ms | 0.67 ms | 0.16 ms |
| Cassandra, single-partition write | 0.27 ms | 0.86 ms | 0.16 ms |
| Kafka, one message stored | 0.16 ms | 0.68 ms | 0.18 ms |
| OpenSearch, one-word search | 0.65 ms | 1.6 ms | 0.11 ms |
| OpenSearch, one document indexed | 1 ms | 4.4 ms | 0.11 ms |
| NGINX, one request passed on | 0.16 ms | 0.41 ms | 0.073 ms |
| Kong, one request passed on, with a key check and a rate limit | 0.38 ms | 1.1 ms | 0.097 ms |
| Node, one query, JSON out | 0.27 ms | 1.1 ms | 0.09 ms |
| Node, a read, an update, JSON out | 0.55 ms | 1.4 ms | 0.09 ms |
| Go, one query, JSON out | 0.22 ms | 0.7 ms | 0.091 ms |
| Go, a read, an update, JSON out | 0.5 ms | 1.4 ms | 0.091 ms |

Outside the catalogue's range, for the Lead to decide on:

- Redis token bucket, one check (seen by the client): measured 0.11 ms, range 0.2–2 ms. The typical value is 4.7 times what was measured. The client waited 0.084 ms in all (p50), also under the range.
- Postgres, read by primary key (the engine's mean): measured 0.018 ms, range 0.1–2 ms. The typical value is 27 times what was measured. The client waited 0.1 ms in all (p50), which is not under the range, so this one is less certain.
- Postgres, single-row insert (the engine's mean): measured 0.18 ms, range 0.5–10 ms. The typical value is 11 times what was measured. The client waited 0.24 ms in all (p50), also under the range.
- MySQL, read by primary key (the engine's mean): measured 0.055 ms, range 0.1–2 ms. The typical value is 9.1 times what was measured. The client waited 0.1 ms in all (p50), which is not under the range, so this one is less certain.
- Cassandra, single-partition read (the engine's mean): measured 0.13 ms, range 0.5–5 ms. The typical value is 15 times what was measured. The client waited 0.28 ms in all (p50), also under the range.
- Kafka, one message stored (seen by the client): measured 0.2 ms, range 1–10 ms. The typical value is 10 times what was measured. The client waited 0.16 ms in all (p50), also under the range.
- OpenSearch, one-word search (the engine's mean): measured 0.33 ms, range 2–50 ms. The typical value is 31 times what was measured. The client waited 0.65 ms in all (p50), also under the range.
- OpenSearch, one document indexed (the engine's mean): measured 0.036 ms, range 1–20 ms. The typical value is 139 times what was measured. The client waited 1 ms in all (p50), which is not under the range, so this one is less certain.
- Kong, one request passed on, with a key check and a rate limit (processor time): measured 0.28 ms, range 0.3–5 ms. The typical value is 3.5 times what was measured. The client waited 0.38 ms in all (p50), which is not under the range, so this one is less certain.
- Node, one query, JSON out (processor time): measured 0.12 ms, range 1–20 ms. The typical value is 42 times what was measured. The client waited 0.27 ms in all (p50), also under the range.
- Node, a read, an update, JSON out (processor time): measured 0.17 ms, range 2–30 ms. The typical value is 46 times what was measured. The client waited 0.55 ms in all (p50), also under the range.
- Go, one query, JSON out (processor time): measured 0.096 ms, range 0.5–10 ms. The typical value is 21 times what was measured. The client waited 0.22 ms in all (p50), also under the range.
- Go, a read, an update, JSON out (processor time): measured 0.14 ms, range 1–15 ms. The typical value is 29 times what was measured. The client waited 0.5 ms in all (p50), also under the range.

## What one Kafka partition takes

Every sender waits for its reply before it sends again. The simulator gives a partition 4,000 messages a second; with the same number in flight, this one took 37,691. The load generator is one program, so the partition may have had room for more. Against that, this is one broker that keeps no copies, and a cluster with three copies would take fewer from senders that wait.

| Senders | Messages a request | Messages a second |
| --- | --- | --- |
| 1 | 1 | 6,328 |
| 8 | 1 | 37,691 |
| 64 | 1 | 47,224 |
| 8 | 100 | 1,227,500 |

## One box under a rising load

Postgres point reads over 4 connections. The simulator was given the time a read held its connection at a light load, 0.12 ms, and 4 workers, so this tests the queueing and not the catalogue.

| Requests a second | p50 simulated | p50 measured | p99 simulated | p99 measured |
| --- | --- | --- | --- | --- |
| 23,600 | 0.12 ms | 0.11 ms | 0.66 ms | 1.8 ms |
| 27,000 | 0.16 ms | 0.13 ms | 0.83 ms | 3.8 ms |
| 30,300 | 0.27 ms | 0.19 ms | 1.5 ms | 13 ms |
| 33,700 | 15 ms | 130 ms | 39 ms | 212 ms |
| 40,500 | 2,533 ms | 2,408 ms | 3,981 ms | 3,856 ms |

Short of full, the simulated p50 was 1.1 to 1.4 times the measured one, but the real p99 was 2.7 to 8.7 times the simulated one. The simulator is too hopeful about the slowest request in a hundred.

Furthest off: Postgres point reads at 33,700 a second, p50, where the simulator says 15 ms and the real one took 130 ms.

Left out, because the load generator fell behind or requests were still unfinished a minute after the load stopped: 3,400 a second, 10,100 a second, 16,900 a second, 20,200 a second.
