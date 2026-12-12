# Full reference designs for the 12 practice problems

Research note, 2026-12-12. Written in my own words from the sources below and from the 12 `scenario.json` files and the simulator code. Nothing is copied.

## How to read this file

- **Box** = one node: one component type (`src/contracts/components.ts`) and one profile. Where a real system needs something that is not a type (a payment processor, a push connection, a clock), it is listed under "Cannot be modelled" at the end, not as a box.
- **Ops** = the operation names a request carries. Today's slice op names are used; new names are marked (new).
- **Run or review** is binary. Test: if this box were deleted, would a p99, error-rate, throughput, queue-lag or monthly-cost check, or the outcome of a `down`/`slow` failure, change for some operation? Deleting pure overhead only makes checks easier, so those boxes are REVIEW.
  - **RUN** = deleting it fails or changes a check that exists in the slice today, or the check is named in the row.
  - **REVIEW** = judged only by the reviewer or a written answer. Written "REVIEW today; RUN once op X with check Y exists" where a new op plus check would make it testable.
- Simulator facts read from `src/contracts/graph.ts`, `src/sim/des/index.ts`, `src/sim/model.ts`, `src/contracts/sim.ts` that decide the verdicts:
  - Invariants: `p99_below` (per op or worst op), `error_rate_below`, `throughput_at_least`, `monthly_cost_below`, `queue_lag_below` (one global number). Failures: `down` (optionally some instances) and `slow` (a factor) on a node.
  - Async edges are fire-and-forget: the downstream time is not in the op's p99, but the load still lands downstream, and an async error does not fail the op.
  - A cache takes its downstream edges only on a miss (static `hitRate`). So a lock drawn as a cache would skip the database on a "hit"; it is only usable as a plain hop.
  - A queue replies after enqueue; consumers drain later and the delay is queue lag, not request latency.
  - A rate limiter protects only what sits behind its outgoing arrow, rejects over-rate calls as errors, and is one global rps cap for the ops routed through it, not per client.
  - Shards and replicas spread load evenly: no hot partitions.
- Every slice today is one steady load plus at most a burst or a slowdown; "missing check" below means a new op in `testCases[].load.operations` plus an `invariants` entry.
- Load balancers, gateways and clients are REVIEW everywhere (plumbing and auth; deleting them cannot fail a check). Clients are the load source and are not repeated in the tables.

## Sources (all fetched 2026-12-12)

Hello Interview free breakdowns (the bar for the level; some pages are partly paywalled, so only the visible outline and numbers were used for those marked outline):
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/bitly (full)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/distributed-rate-limiter (full)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/notification-system (outline and scale numbers)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/metrics-monitoring (outline and scale numbers)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster (full)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/uber (full)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/youtube (full)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/ad-click-aggregator (counting, stream vs batch)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/whatsapp (chat storage, write rate)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/distributed-cache (outline)
- https://www.hellointerview.com/learn/system-design/problem-breakdowns/chatgpt (outline)
Other public sources:
- https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md (CC BY 4.0)
- https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/query_cache/README.md (CC BY 4.0)
- https://github.com/twitter-archive/snowflake/tree/snowflake-2010 (Snowflake README)
- https://discord.com/blog/how-discord-stores-trillions-of-messages
Blocked (HTTP 403) and not used: the Twitter Snowflake announcement post and the Netflix viewing-data post.

Figures marked (est.) are my own back-of-envelope numbers. Search autocomplete has no Hello Interview breakdown in the free set, so its numbers are mostly (est.). The notification, metrics and ChatGPT pages were outline-only.

---

## 1. url-shortener

Today: `redirect-storm`, ops `redirect` 99% and `create` 1%, 40,000 rps. Checks: redirect p99 under 20 ms, errors under 1%. Best reference: LB, app, Redis cache-aside, Postgres.

### Use cases (mid level)
1. Create a short link from a long URL, optionally with a custom alias and an expiry date.
2. Redirect a click from the code to the long URL (302, so we keep control).
3. Refuse a taken alias; never issue the same generated code twice.
4. Expired links stop working (410).
5. Count clicks without slowing the redirect (HI puts analytics below the line; our senior level has it).

### Key numbers
- HI: 1 billion links, 100 million daily users, redirect under 100 ms, 99.99% available, reads about 1000:1 over writes. System Design Primer's pastebin twin uses 10:1 and 40 reads/s average. HI's 100M users x 5 redirects a day is about 500M a day, roughly 6,000/s average.
- Our cell: 40,000 rps at 99:1, a peak slice of the same service.
- 7 base62 characters give 62^7, about 3.5 trillion codes; 1 billion links need only 6.
- A row is about 500 bytes (est.): 1 billion rows is about 0.5 TB; the hot set is a few GB and fits in memory.

### Boxes (11)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Load balancer | load_balancer / nginx | redirect, create | REVIEW |
| Gateway | api_gateway / kong | create | REVIEW (auth, per-user quota) |
| Redirect service | app_server / go | redirect | RUN: instances set throughput; redirect p99 |
| Write service | app_server / go | create | REVIEW today; RUN once `create` has a p99 check (a separate pool is then testable under a create burst) |
| Hot-link cache | cache / redis | redirect | RUN: hitRate sets database load |
| Code counter | cache / redis (counter, hands each write instance a range) | create | REVIEW: only adds a hop; its job (no collision check per write) is invisible |
| Link database | database / postgres (replicas 2) | redirect (miss), create | RUN: load, replica `down`; primary-key uniqueness and alias race are REVIEW |
| Click queue | queue / kafka | click_event (new, async from Redirect service) | REVIEW today; RUN once `click_event` exists with a `queue_lag_below` check |
| Click counter | worker / go | click_event | same as Click queue (drain rate decides lag) |
| Click store | database / cassandra | click_event, stats (new) | REVIEW today; RUN once `stats` p99 exists |
| Expiry sweeper | worker / go | background | REVIEW: no op or check touches it |

Arrows:
- Browser -> LB [redirect, create]; LB -> Redirect service [redirect]; LB -> Gateway [create]; Gateway -> Write service [create].
- Redirect service -> Hot-link cache [redirect]; Redirect service -> Link database [redirect, on miss]; Redirect service -> Click queue [click_event, async].
- Write service -> Code counter [create]; Write service -> Link database [create].
- Click queue -> Click counter [click_event] -> Click store [click_event].
- Expiry sweeper -> Link database [background].

### Deep dives
1. **Unique codes.** Hash plus retry on a unique constraint (simple, collisions grow) vs counter plus base62 (no collisions, guessable, shared counter) vs a range per server (no per-write round trip, gaps on crash).
2. **Redirect speed.** Index, then cache, then replicas; more cache means staler links after an edit, so set the TTL no longer than the expiry.
3. **301 vs 302.** 301 offloads clicks to browsers but loses control and counts; 302 keeps both and costs every click.
4. **Counting clicks.** Write on the redirect path (exact, slows it) vs async queue (eventually right, redirects stay fast).

### Gap
- Use cases missing: custom alias, expiry, click counting, stats read.
- Boxes missing: Write service split, Code counter, Click queue and counter and store, Gateway.
- Checks missing: `create` p99 (none today), queue lag for clicks, a cache `down` failure, a cost cap.

---

## 2. rate-limiter

Today: `runaway-client`, ops `normal` 9% and `noisy` 91%, 55,000 rps. Checks: normal p99 under 30 ms, throughput floor. Best reference routes `noisy` through a `rate_limiter` capped at 1,000 rps.

### Use cases (mid level)
1. Decide allow or reject per request by client identity (API key, user id, IP).
2. Reject with HTTP 429 and headers: the limit, what remains, when to retry.
3. Different limits by rule (per plan, per endpoint).
4. Allow a short burst above the average rate (token bucket).
5. Change rules without a redeploy.

### Key numbers
- HI: 1 million requests a second across 100 million daily users.
- State per client is two numbers (tokens, last refill time): about 100 bytes with key overhead (est.), so 100M clients is about 10 GB, shardable.
- One Redis node does on the order of 100k simple ops/s (est.), so 1M rps of checks needs 10+ shards or local pre-checks.
- The check must cost a few ms at most or it becomes the tail.

### Boxes (9)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Edge load balancer | load_balancer / aws_alb | all | REVIEW |
| Gateway | api_gateway / kong | all (identify client) | REVIEW (client identity, header text) |
| Limiter | rate_limiter / redis_token_bucket | noisy (in the slice; all in a real design) | RUN: error rate on `noisy`, `normal` p99, throughput |
| Limit state | cache / redis (sharded by client key) | all | REVIEW: a hop in the sim; atomic read-refill-decrement is invisible |
| API servers | app_server / go | allowed | RUN: saturate without the limiter |
| Backend database | database / postgres | allowed | RUN: its saturation is what the limiter prevents |
| Rules service | app_server / go | rule edit (new) | REVIEW: off the request path |
| Rules store | database / postgres | rule edit, rule load | REVIEW |
| Limiter fallback | not a box | limiter down | REVIEW (fail open vs closed is policy) |

Arrows (the limiter must sit in front, because it only protects what is behind it):
- Client -> Edge LB [normal]; Client -> Limiter [noisy] (in the slice); in a real design Client -> Edge LB -> Gateway -> Limiter [all].
- Gateway -> Limiter [all]; Limiter -> Limit state [all]; Limiter -> API servers [allowed, all]; API servers -> Backend database [allowed].
- Rules service -> Rules store [rule edit]; Rules store -> Gateway [rule load, async].

### Deep dives
1. **Where to run it.** Gateway or sidecar (no extra hop, needs shared state) vs a separate service (one more hop and failure point). HI picks the gateway.
2. **Algorithm.** Token bucket (bursts, two numbers) vs sliding window log (exact, memory heavy) vs fixed window (spike at the boundary). Do read, refill and decrement in one atomic script or two gateways each let the same request through.
3. **Limiter down.** Fail open (backend may be flooded) vs fail closed (we are down). Usually fail open with a local fallback limit.
4. **Hot keys and exactness.** One abusive key hammers one Redis shard; local pre-limits cut that at the price of approximate counts across gateways.

### Gap
- Use cases missing: 429 with retry hints, per-plan limits, burst allowance, dynamic rules.
- Boxes missing: Gateway, Limit state, Rules service and store.
- Checks missing: `down` on the limiter and its error rate; a cost check; per-client fairness cannot be run.

---

## 3. notifications

Today: `sale-email`, one op `send`, 10,000 sends/s for 10 s (200 rps in the cell). Checks: send p99 under 50 ms, errors under 1%, queue lag under 120 s. Best reference: app, Kafka, worker, Postgres.

### Use cases (mid level)
1. Accept a send request (push, email or SMS) from an internal service, now or later; acknowledge only when it is safely stored.
2. Deliver it on the right channel, honouring opt-outs and quiet hours.
3. Send a campaign (one message to a segment) without blocking the sender.
4. Retry a failed delivery, park permanent failures, never send twice.
5. Urgent messages (one-time passcodes) jump ahead of bulk.

### Key numbers
- HI: 10 million a day is about 100/s average; design for surges of 5,000/s (about 50x); one campaign of 1 million in 5 minutes is over 3,000/s.
- Our cell: 100,000 messages over 10 s with a 2-minute lag allowance.
- A notification row is about 200 bytes (est.): 10M a day is about 2 GB.
- Provider limits (email, SMS) are the true ceiling, which is why a queue exists.

### Boxes (11)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Gateway | api_gateway / kong | send, campaign | REVIEW (auth, per-team quota) |
| Notification API | app_server / go | send, campaign (new) | RUN: send p99 |
| Duplicate guard | cache / redis (idempotency key, 24 h) | send, deliver (new) | REVIEW: extra hop; dedupe correctness invisible |
| Preferences cache | cache / redis | send | REVIEW today; RUN once a `send` p99 includes the preference read and the database is slowed |
| Preferences database | database / postgres | send (miss) | same as Preferences cache |
| Notification store | database / cassandra | send (write before ack), status | RUN: slow or down shows as send p99 or errors |
| Bulk queue | queue / kafka | send, campaign | RUN: lag check under 120 s |
| Urgent queue | queue / kafka | send (priority) | REVIEW: lag is one global number, so urgent-vs-bulk separation cannot be judged |
| Campaign expander | worker / go | campaign (new) | REVIEW today; RUN once `campaign` exists with `fanout` and a lag check |
| Delivery workers | worker / go | deliver (new) | RUN: drain rate decides lag |
| Retry queue | queue / sqs | retry (new) | REVIEW today; RUN once a `down` failure on Delivery workers is in a test |

Arrows:
- Sending service -> Gateway [send, campaign] -> Notification API [send, campaign].
- Notification API -> Duplicate guard [send]; Notification API -> Preferences cache [send] -> Preferences database [send, miss]; Notification API -> Notification store [send].
- Notification API -> Urgent queue [send, priority]; Notification API -> Bulk queue [send, campaign].
- Bulk queue -> Campaign expander [campaign] -> Bulk queue [campaign, per-user messages, async].
- Urgent queue and Bulk queue -> Delivery workers [deliver] -> Notification store [status]; Delivery workers -> Retry queue [retry, async] -> Delivery workers.

### Deep dives
1. **Never lose an accepted message.** Write to the store, then ack (slower accept, safe) vs ack from the queue alone (fast, lost on a bad failover).
2. **Priority under a campaign blast.** Separate queues and pools (clean, more to run) vs one queue with priorities (simple, head-of-line risk).
3. **Duplicates with at-least-once.** Idempotency key checked before each send (extra read) vs accept occasional duplicates.
4. **Fan-out for a campaign.** Expand at accept time (big write burst) vs expand by workers (cheap accept, slower finish).

### Gap
- Use cases missing: a `deliver` op with its own check, retry, preferences, urgent vs bulk, scheduled sends.
- Boxes missing: Duplicate guard, Preferences, Urgent queue, Campaign expander, Retry queue, Gateway.
- Checks missing: per-class lag (not expressible), `down` on a delivery pool, a cost cap. Scheduled sends (a scheduler worker polling due messages) are REVIEW.

---

## 4. consistent-hashing

Today: `write-wall`, a chat message store: ops `save` 90% and `load` 10%, 20,000 rps. Checks: save p99 under 100 ms, errors under 1%, queue lag under 250 ms. References: replicas, queued writes, six shards. The title says consistent hashing; the content is "shard a write-heavy store".

### Use cases (mid level)
Pick one reading.
- **A. Message store (what the slice tests):** save a message; load a conversation's recent messages in order; a conversation's messages stay together; add storage without reshuffling everything.
- **B. Sharded key-value store or cache (what the name suggests; HI distributed-cache outline):** put and get a key; add a node and move only a fraction of keys; survive a node failure through replicas; a hot key does not melt one node.

### Key numbers
- HI WhatsApp: 200M active users x 20 messages a day is 4 billion a day, about 40,000 a second, plus per-recipient inbox writes.
- Discord: key is (channel, time bucket), ids are time-sortable; about 177 nodes with trillions of messages; one hot channel degraded latency cluster-wide because reads and writes use quorum.
- Our cell: 20,000 rps, 18,000 saves/s. One Postgres commits a few thousand writes a second (est.), hence about six shards.
- 100 to 200 virtual nodes per server keep a ring within a few percent of even (est.).

### Boxes (reading A, 10)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Load balancer | load_balancer / nginx | save, load | REVIEW |
| Message service | app_server / go | save, load | RUN: save p99 |
| Shard router (ring in the app) | app_server / go | save, load | REVIEW: ring balance is invisible; shards spread evenly in the sim |
| Write buffer | queue / kafka (partition by conversation) | save | RUN: replaces direct DB writes; lag check under 250 ms |
| Writers | worker / go | save | RUN: drain rate decides lag |
| Message database | database / cassandra (shards n) | save, load | RUN: shard count sets save p99 and errors; a shard `down` |
| Recent-messages cache | cache / redis | load | REVIEW today; RUN once `load` has a p99 check |
| Search index | search_index / elasticsearch | search (new, senior) | REVIEW today; RUN once `search` exists with p99 |
| Ring membership store | database / generic | rebalance | REVIEW: nothing in a request path |
| ID source | app_server / go (time-sortable id) | save | REVIEW: ordering and uniqueness |

Arrows: LB -> Message service [save, load]; Message service -> Shard router [save, load]; Shard router -> Write buffer [save] -> Writers [save] -> Message database [save]; Shard router -> Recent-messages cache [load] -> Message database [load, miss]; Message database -> Search index [search, async].

Reading B boxes: Cache proxy (app_server, holds ring) -> cache nodes (cache / redis, `instances` n) with replicas -> Backing database (miss); Ring membership store; Rebalance worker. Only cache hitRate, node `down`, and database load are RUN; rebalance cost and key movement are REVIEW.

### Deep dives
1. **Partition key.** Per conversation keeps a thread together but a huge chat is a hot partition; add a time bucket (Discord) at the cost of range reads across buckets.
2. **Ring and virtual nodes.** Adding a node moves about 1/N of the keys; more virtual nodes balance better but cost more to store and gossip.
3. **Absorbing bursts.** Queue in front (smooth, adds delay) vs more shards (no delay, more cost, hard to shrink).
4. **Replication and quorum.** Quorum survives a node loss but one hot partition drags every quorum that touches it.

### Gap
- Use cases missing: conversation order, delete, search, all of reading B.
- Boxes missing: Router, ID source, Read cache, Search index, Membership.
- Checks missing: a `load` p99 (none), a shard `down`; hot-key skew and rebalance cost cannot be tested.

---

## 5. unique-id-generator

Today: `order-ids`, one op `next_id`, 20,000 rps. Checks: p99 under 20 ms, errors under 1%. References: Postgres sequence, sharded sequence, Snowflake in the app tier.

### Use cases (mid level)
1. Hand out a new unique id on any server, no two ever equal.
2. Ids sort roughly by time (newest first lists).
3. Ids fit 64 bits (compact indexes).
4. Survive a restart or a clock stepping back without duplicates.

### Key numbers
- Snowflake README: 41 bits of milliseconds (about 69 years from a custom epoch), 10 bits of machine id (1,024 machines), 12 bits of sequence (4,096 per ms per machine, about 4 million a second per machine). Roughly time-sorted ("k-sorted"), under 64 bits, about 2 ms response.
- Our cell: 20,000 ids/s is far below one machine's ceiling; correctness is the work.
- A central ticket database caps at one database's commit rate (low thousands a second) unless it hands out ranges (est.).

### Boxes (6)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Load balancer | load_balancer / nginx | next_id | REVIEW |
| ID service | app_server / go (each instance has a worker id) | next_id | RUN: p99 and throughput |
| Ticket database | database / postgres | next_id (sequence design) | RUN: its commit rate is the bottleneck in the comparison |
| Block allocator | database / postgres (hands out ranges of 1,000) | next_id (on block miss) | RUN as the Ticket database's miss path; approximate "local block left" as a cache hitRate 0.999 in front of it |
| Worker id registry | database / postgres | boot | REVIEW: not on the request path |
| Clock | not a box | next_id | REVIEW (see Cannot be modelled) |

Arrows: LB -> ID service [next_id]; ID service -> Block allocator [next_id, on block miss] (range design only); ID service -> Ticket database [next_id] (sequence design only); ID service -> Worker id registry [boot, async].

### Deep dives
1. **Central sequence vs Snowflake.** Gap-free and simple but one bottleneck and failure point, vs no per-id coordination but needs worker ids and sane clocks.
2. **Clock going backwards.** Refuse or wait (safe, a pause) vs bump a logical counter (no pause, drifts).
3. **Batching ranges.** Hand each server 1,000 ids (little database traffic, gaps and loss on crash) vs one at a time.
4. **Sortable vs random.** Time-sorted ids suit indexes and newest-first lists but reveal order volume; random ids hide it and fragment indexes.

### Gap
- Use cases missing: sortable order, short ids, restart safety.
- Boxes missing: Worker id registry, Block allocator.
- Checks missing: a range-refill spike, a database `slow` during refill. Uniqueness itself is REVIEW.

---

## 6. metrics-monitoring

Today: `flush-burst`, ops `ingest` 98% and `query` 2%, 20,000 rps base, 40,000 points/s for 10 s. Checks: ingest p99 under 100 ms, errors under 1%, queue lag under 250 ms. Best reference: app, Kafka, workers, a write-friendly store.

### Use cases (mid level)
1. Ingest points (host, metric, value, time) from agents.
2. Query a series over a time range with filters and aggregation (dashboards).
3. Alert when a rule (a threshold over a window) is breached, and notify.
4. Keep old data cheaply (rollups, cold storage); senior.
5. Accept late and out-of-order points.

### Key numbers
- HI: 500,000 servers x 100 points every 10 s is 5 million points/s, 100 to 200 bytes each, about 1 GB/s raw. Dashboards in seconds over weeks; alerts within a minute; favour availability over consistency for dashboards.
- Raw at 1 GB/s is about 86 TB a day, so rollups matter (est.).
- Our cell is about a 1,000th of that.

### Boxes (11)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Load balancer | load_balancer / nginx | ingest, query | REVIEW |
| Ingest service | app_server / go | ingest | RUN: ingest p99 |
| Ingest queue | queue / kafka | ingest | RUN: lag check; absorbs the flush |
| Writers | worker / go | ingest | RUN: drain rate decides lag |
| Time-series store | database / cassandra (shards n) | ingest, query | RUN: write capacity sets lag and errors |
| Query service | app_server / go | query | REVIEW today; RUN once `query` has a p99 check |
| Query cache | cache / redis | query | REVIEW today; same as Query service |
| Rollup worker | worker / go | rollup (new, background) | REVIEW today; RUN once it shares the queue and lag counts it |
| Cold tier | object_store / s3 | query (old range) | REVIEW today; RUN once a `monthly_cost_below` check includes retention |
| Alert evaluator | worker / go | alert (new) | REVIEW today; RUN once `alert` exists with a staleness check |
| Alert queue | queue / sqs | alert | REVIEW (hand-off to design 3) |

Arrows: LB -> Ingest service [ingest]; Ingest service -> Ingest queue [ingest] -> Writers [ingest] -> Time-series store [ingest]; Ingest queue -> Alert evaluator [alert, second consumer]; Ingest queue -> Rollup worker [rollup] -> Time-series store [rollup] and -> Cold tier [rollup]; LB -> Query service [query] -> Query cache [query] -> Time-series store [query, miss] -> Cold tier [query, old range]; Alert evaluator -> Alert queue [alert].

### Deep dives
1. **Write path under bursts.** Queue between ingest and store (smooths the flush, adds seconds) vs write directly (lower delay, drops points when the store stalls).
2. **Fast queries over weeks.** Rollups at several resolutions (fast, loses raw detail) vs scan raw (exact, slow).
3. **Alert latency.** Evaluate from the stream (seconds) vs poll the store (simple, minute-level).
4. **Cardinality.** Every new label value is a new series; cap labels per tenant (protects the store, drops data) vs allow (surprise cost).

### Gap
- Use cases missing: query is a 2% side op with no check, no alerts, no retention, no late data.
- Boxes missing: Query cache, Rollup, Cold tier, Alert evaluator and queue.
- Checks missing: `query` p99; `down` or `slow` on the store; a retention cost cap. Out-of-order handling and cardinality control are REVIEW.

---

## 7. search-autocomplete

Today: `prefix-surge`, ops `suggest` 99% and `log_query` 1%, 30,000 rps. Checks: suggest p99 under 100 ms, errors under 1%. Best reference: CDN, Redis prefix cache, Elasticsearch, a log write.

### Use cases (mid level)
1. Suggest the top few completions for a prefix after each keystroke.
2. Log a finished search so popularity can be counted.
3. Suggestions follow popularity and trends through a periodic rebuild, off the hot path.
4. Filter blocked terms.
5. Personal history (senior).

### Key numbers (mostly est.)
- A client that waits for a typing pause of 100 to 200 ms sends roughly 2 to 5 times fewer requests than one per keystroke (est.). Latency target under 100 ms end to end.
- Hundreds of millions of distinct prefixes exist, but a few million prefixes take almost all traffic (est.).
- System Design Primer query-cache page: popular queries should nearly always hit an in-memory cache in front of the index; memory is limited, so evict the least recently used.

### Boxes (10)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Edge cache | cdn / cloudflare | suggest | RUN: hitRate |
| Load balancer | load_balancer / nginx | suggest, log_query | REVIEW |
| Suggest service | app_server / go | suggest | RUN: p99 |
| Prefix cache | cache / redis (prefix -> top 10) | suggest | RUN: hitRate |
| Suggestion index | search_index / elasticsearch | suggest (miss) | RUN: shards and concurrency; index lag is reported, not asserted |
| Log service | app_server / go | log_query | REVIEW today; RUN once `log_query` has a p99 check |
| Search log queue | queue / kafka | log_query | REVIEW today; RUN once `log_query` has a lag check |
| Counter worker | worker / go | log_query | same as Search log queue |
| Query counts | database / cassandra | log_query | same as Search log queue |
| Index builder | worker / go (hourly rebuild) | rebuild (new, background) | REVIEW: freshness is not a check |

Arrows: Browser -> Edge cache [suggest] -> LB [suggest, miss]; Browser -> LB [log_query]; LB -> Suggest service [suggest]; Suggest service -> Prefix cache [suggest] -> Suggestion index [suggest, miss]; LB -> Log service [log_query] -> Search log queue [log_query] -> Counter worker [log_query] -> Query counts [log_query]; Query counts -> Index builder [rebuild] -> Suggestion index and Prefix cache [rebuild, async].

### Deep dives
1. **Data structure.** Trie with precomputed top-k per node (fast, memory heavy, rebuilt offline) vs search index prefix query (flexible, slower).
2. **Freshness vs speed.** Rebuild hourly or daily (cheap, stale on trends) vs stream updates (fresh, costly).
3. **Cache layers.** Browser, edge, Redis: each layer cuts load and adds staleness; short TTLs for trending prefixes.
4. **Log pipeline.** Queue and count in batches vs live counts (exact, hot rows on popular queries).

### Gap
- Use cases missing: trending refresh, blocklist, personal history; the log path has no p99 check.
- Boxes missing: Log queue, Counter worker, Query counts, Index builder, a separate Log service.
- Checks missing: `log_query` p99 and lag; a cache `down` (does the index survive a cold cache); suggestion freshness is REVIEW.

---

## 8. ai-assistant

Today: `model-bill`, ops `simple` 80% and `hard` 20%, 20 questions/s. Checks: simple p99 under 3 s, hard p99 under 12 s, errors under 1%, plus a level cost cap. Best reference: small model for simple, large model for hard.

### Use cases (mid level)
1. Answer a simple question quickly and cheaply.
2. Answer a hard question with the better model.
3. Carry the conversation across turns.
4. Stream the answer as produced.
5. Hand over to a person; keep spend per customer in budget (senior).

### Key numbers
- Slice figures: a large model call about 4.5 s and about 0.5p; a small one about 1.2 s and about 0.02p (the slice states these in dollars; converted roughly). A provider limit of about 50 calls in flight.
- HI ChatGPT outline: token streaming, reconnects, scheduling and fairness across a limited inference pool, controlling cost as history grows.
- Input tokens grow roughly linearly with turn count if the whole history is re-sent (est.).

### Boxes (11)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Gateway | api_gateway / kong | simple, hard | REVIEW |
| Per-user limiter | rate_limiter / redis_token_bucket | simple, hard | REVIEW today; RUN once a test pushes one customer above budget and checks errors on the others (global cap, not per user) |
| Load balancer | load_balancer / nginx | simple, hard | REVIEW |
| Assistant service | app_server / go | simple, hard | RUN |
| Answer cache | cache / redis | simple | RUN: hit skips the model; low hitRate for account questions |
| Router | llm_call / gemini_flash_lite | simple, hard | RUN: an added call per question, a real p99 and cost trade |
| Small model | llm_call / gemini_flash_lite | simple | RUN: p99, cost |
| Large model | llm_call / claude_sonnet | hard | RUN: concurrency limit, p99, cost |
| Conversation store | database / postgres | simple, hard (read history, write turn) | REVIEW today; RUN once history is read on each turn and the database is slowed |
| Handover queue | queue / sqs | handover (new) | REVIEW today; RUN once `handover` exists with a lag check |
| Usage ledger | queue / kafka | simple, hard (async) | REVIEW: spend rules and budgets are judged by review |

Arrows: Gateway -> Per-user limiter [simple, hard] -> LB [simple, hard] -> Assistant service [simple, hard]; Assistant service -> Conversation store [simple, hard]; Assistant service -> Answer cache [simple]; Assistant service -> Router [simple, hard] then Router -> Small model [simple] and Router -> Large model [hard]; Assistant service -> Usage ledger [simple, hard, async]; Assistant service -> Handover queue [handover].

### Deep dives
1. **Routing.** Rules or a small classifier (cheap, mistakes send hard questions to the small model) vs always the large model (best answers, several times the bill). Judge routing quality with an evaluation set, not the sim.
2. **Caching.** Exact cache (safe, low hit rate) vs semantic cache (higher hit rate, can return a wrong answer).
3. **Context cost.** Send full history (accurate, grows costly) vs summarise or window (cheap, may forget).
4. **Overload.** Reject over the limit (honest, errors) vs queue (nobody refused, answers late) vs fall back to the small model.

### Gap
- Use cases missing: history, handover, streaming, per-user budget.
- Boxes missing: Router, Conversation store, Per-user limiter, Handover queue, Usage ledger.
- Checks missing: time to first token (the sim has total time only), a model `down` with fallback, a per-user cost cap (cost checks are global per level).

---

## 9. ticketing

Today: `event-page`, ops `view_page` 10%, `seat_map` 26%, `hold_seat` 64%, 19,500 rps. Checks: p99 under 200 ms each, throughput floor; three tests (steady, ramp, rush doubles). Best reference: CDN page, cache reads, limiter as waiting room, Postgres holds.

### Use cases (mid level)
1. Show the event page.
2. Show the seat map with what is free.
3. Hold a chosen seat for about 10 minutes without selling it twice.
4. Pay and confirm (hold becomes a booking; an expired hold frees the seat).
5. A waiting room admits buyers at a pace the system can take.

### Key numbers
- HI: design for around 10 million users on one event; holds last 10 minutes; the lock is a key with a time-to-live; the database stays the last line against double sale.
- Our slice: about 500,000 waiting; 19,500 rps in the cell, 64% hold attempts.
- A seat row is about 100 bytes: a 70,000-seat stadium is about 7 MB, so the whole seat map fits in cache (est.).

### Boxes (11)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Page cache | cdn / cloudfront | view_page | RUN: hitRate |
| Waiting room | rate_limiter / redis_token_bucket | hold_seat | RUN: sheds holds as errors above 1,000 rps; real queue position and fairness are REVIEW |
| Gateway | api_gateway / kong | hold_seat, confirm | REVIEW |
| Load balancer | load_balancer / nginx | all | REVIEW |
| Event service | app_server / go | view_page, seat_map | RUN |
| Booking service | app_server / go | hold_seat, confirm (new) | RUN |
| Seat-map cache | cache / redis | view_page, seat_map | RUN: hitRate |
| Seat lock | cache / redis (set-if-absent, TTL 10 min) | hold_seat | REVIEW: a cache box cannot express exclusivity and skips downstream on a hit; as a plain hop it only adds time |
| Ticket database | database / postgres (replicas) | seat_map, view_page (miss), hold_seat, confirm | RUN: the hold write load; no-double-sale (optimistic version or row lock) is REVIEW |
| Confirm handler | app_server / go | confirm (new) | REVIEW today; RUN once `confirm` exists with p99 |
| Event search | search_index / elasticsearch | search (new, senior) | REVIEW today; RUN once `search` exists with p99 |

Arrows: Fan -> Page cache [view_page] -> LB [view_page, miss]; Fan -> LB [seat_map]; Fan -> Waiting room [hold_seat] -> Gateway [hold_seat] -> LB [hold_seat]; LB -> Event service [view_page, seat_map] -> Seat-map cache [view_page, seat_map] -> Ticket database [view_page, seat_map, miss]; LB -> Booking service [hold_seat, confirm] -> Seat lock [hold_seat] and -> Ticket database [hold_seat, confirm]; Confirm handler -> Ticket database [confirm].

### Deep dives
1. **Holding a seat.** Status and expiry column (simple, readers filter two fields, a cron frees late) vs Redis key with TTL (auto expiry, another system, seat map must merge two sources) vs long database locks (rejected: they tie up connections). Keep the database check as the last line.
2. **Hot event page.** Cache and CDN the static parts; seat availability stays short-lived (1 to 2 s).
3. **Fairness at sale time.** Virtual waiting room (protects the system, needs an admission service) vs let everyone in (everyone fails together).
4. **Payment expiry race.** The hold expires while the card is processing; the database transaction must fail one buyer cleanly.

### Gap
- Use cases missing: confirm and pay, search, expiry.
- Boxes missing: Seat lock (holds go straight to the database today), Confirm handler, Gateway.
- Checks missing: a `confirm` op, a cache `down` (cold stampede), a database `slow` during the rush (none today). Double sale is REVIEW.

---

## 10. video-streaming

Today: `play-position`, ops `save_position` 99.6% and `resume` 0.4%, 10,000 rps. Checks: resume p99 under 200 ms, save p99 under 100 ms, errors under 1%; tests include a store `slow` for 20 s. Best reference: cache plus queue plus Cassandra. Only a tenth of a streaming design.

### Use cases (mid level)
1. Upload a video (direct to storage), process it into segments and formats.
2. Play: fetch the manifest, then segments from the nearest edge, switching quality with bandwidth.
3. Save the play position while watching.
4. Resume on another device from the last saved position.
5. A "continue watching" list (senior).

### Key numbers
- Our brief: about 20 million watching at peak. Saving every 30 s is about 670,000 saves/s worldwide (est.); the cell is about one 67th.
- HI YouTube: segments a few seconds long; a manifest lists renditions; upload by presigned URL to blob storage with multipart resume; transcoding is a parallel job graph.
- A position row is tiny; the write rate is the problem. Video bytes dominate cost: a 2-hour film at several renditions is several GB (est.), served from edges.

### Boxes (13)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Edge | cdn / cloudfront | play (new) | REVIEW today; RUN once `play` exists with p99 and a cost check on egress |
| Origin store | object_store / s3 | play (miss), upload (new) | REVIEW today; RUN once `play` or `upload` exists and a cost check covers storedGb |
| Load balancer | load_balancer / nginx | all API | REVIEW |
| Playback service | app_server / go | play | REVIEW today; RUN once `play` exists |
| Metadata database | database / postgres | play, upload | REVIEW today; RUN once `play` p99 exists |
| Upload service | app_server / go | upload | REVIEW today; RUN once `upload` exists |
| Transcode queue | queue / sqs | upload | REVIEW today; RUN once `upload` exists with a lag check |
| Transcode workers | worker / go | upload | same as Transcode queue (drain rate decides time to publish) |
| Position service | app_server / go | save_position, resume | RUN |
| Position cache | cache / redis (hitRate 0.97) | save_position, resume | RUN |
| Position write queue | queue / kafka | save_position | RUN: lag during the slow store |
| Position writer | worker / go (batches, last write wins) | save_position | RUN: drain rate decides lag |
| Position store | database / cassandra (shards n) | save_position, resume | RUN: the `slow` failure test |


Arrows: Viewer -> Edge [play] -> Origin store [play, miss]; Viewer -> LB [play, upload, save_position, resume]; LB -> Playback service [play] -> Metadata database [play]; LB -> Upload service [upload] -> Origin store [upload]; Origin store -> Transcode queue [upload, async] -> Transcode workers [upload] -> Origin store [upload]; LB -> Position service [save_position, resume] -> Position cache [save_position, resume] -> Position write queue [save_position] -> Position writer [save_position] -> Position store [save_position]; Position cache -> Position store [resume, miss].

### Deep dives
1. **Position writes.** Newest position in Redis, flushed in batches through a queue (cheap, a crash loses seconds) vs write every ping to the database (exact, 670k writes/s).
2. **Two devices, one title.** Last write wins by server time (simple, can go back) vs a version per device (more correct, more state).
3. **Adaptive streaming.** Short segments plus a manifest let the client switch quality (smooth, more files and a bigger pipeline) vs one file per quality (simple, stalls on weak networks).
4. **Transcoding.** Split, transcode pieces in parallel, stitch the manifest (fast, job graph and retries) vs one machine per file (simple, slow for long films).

### Gap
- Use cases missing: upload and process, play (manifest and segments), continue-watching.
- Boxes missing: Edge, Origin store, Playback, Metadata, Upload service, Transcode queue and workers.
- Checks missing: `play` start p99, CDN hit-rate and egress cost, transcode lag. Encoding quality and bitrate switching are REVIEW.

---

## 11. ride-hailing

Today: `stadium-requests`, ops `request_ride` 67% and `ride_status` 33%, 12,000 rps for one zone. Checks: p99 under 200 ms each, errors under 5%, queue lag under 60 s; three tests (steady, surge, database slow 4 s). References: synchronous, shed with a limiter, queued. All three already have a gateway.

### Use cases (mid level)
1. Request a ride.
2. Match it to a nearby free driver.
3. The driver accepts or declines; a driver gets one offer at a time.
4. The rider sees status.
5. Drivers send their location every few seconds.

### Key numbers
- HI Uber: about 10 million drivers pinging every 5 s is about 2 million location writes a second worldwide; losing a few seconds of pings is harmless. A single event can bring 100,000 requests from one place. Offer window: a lock with a 10 s time-to-live.
- Our slice: one zone, 12,000 rps; 160,000 people leave the stadium.
- A location record is about 50 bytes; 10M drivers is about 500 MB in memory (est.).

### Boxes (11)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Request limiter | rate_limiter / redis_token_bucket | request_ride | RUN: sheds as errors above capacity |
| Gateway | api_gateway / kong | all | REVIEW |
| Load balancer | load_balancer / nginx | all | REVIEW |
| Ride service | app_server / go | request_ride, ride_status | RUN |
| Ride database | database / postgres | request_ride, ride_status (miss) | RUN: the slow-database test |
| Status cache | cache / redis (hitRate 0.95) | ride_status | RUN |
| Match queue | queue / kafka (partition by zone cell) | request_ride | RUN: lag check under 60 s |
| Matching workers | worker / go | request_ride (match step) | RUN: drain rate |
| Location service | app_server / go | driver_ping (new) | REVIEW today; RUN once `driver_ping` exists with p99 |
| Location store | cache / redis (geo index) | driver_ping, match | REVIEW today; RUN once `driver_ping` exists; nearest-search accuracy is REVIEW |
| Driver lock | cache / redis (TTL 10 s) | match | REVIEW: exclusivity and expiry invisible; as a cache it would skip downstream on a hit |

Arrows: Rider -> Request limiter [request_ride] -> Gateway [request_ride]; Rider -> Gateway [ride_status]; Gateway -> LB [all] -> Ride service [request_ride, ride_status]; Ride service -> Ride database [request_ride]; Ride service -> Status cache [ride_status] -> Ride database [ride_status, miss]; Ride service -> Match queue [request_ride] -> Matching workers [request_ride] -> Location store [match] and -> Driver lock [match] and -> Ride database [match]; Driver -> Gateway -> Location service [driver_ping] -> Location store [driver_ping].

### Deep dives
1. **Location updates at scale.** Geo-indexed in-memory store (fast, a crash loses seconds) vs database (durable, falls over at millions a second).
2. **Spatial index.** Geohash cells (simple, border cases) vs quadtree (adapts to density, more code).
3. **One offer at a time.** Redis lock with TTL (auto release if the driver ignores it, depends on Redis) vs database status (consistent, slower, needs its own timeout).
4. **Surge handling.** Queue (nobody lost, delay) vs shed (fast failure, riders retry); partition by area so a stadium does not block a city.

### Gap
- Use cases missing: driver ping, match and offer, accept or decline, cancel.
- Boxes missing: Location service and store, Driver lock, a push step.
- Checks missing: time to match as its own op; a `down` on the match queue or location store; per-zone lag (global only). No-double-assign is REVIEW.

---

## 12. player-profiles

Today: `launch-night`, ops `lookup` 99% and `register` 1%, 40,000 rps. Checks: lookup p99 under 20 ms, errors under 1%. A disguised twin of design 1 (code -> player id, link -> profile, redirect -> lookup, create -> register).

### Use cases (mid level)
1. Look up a profile by id at login.
2. Register a new player (unique id, unique display name).
3. Update a profile and see it soon.
4. Count logins without slowing lookups.
5. Read another player's profile (friend, leaderboard).

### Key numbers
- Our cell: 40,000 rps at 99:1; millions of logins within minutes.
- A profile is about 1 KB: 10 million players is about 10 GB, small enough to cache whole (est.).
- Updates are more frequent than link edits in design 1.

### Boxes (10)
| Label | Type / profile | Ops through it | Run or review |
|---|---|---|---|
| Load balancer | load_balancer / nginx | all | REVIEW |
| Gateway | api_gateway / kong | all | REVIEW |
| Profile service | app_server / go | lookup, update (new) | RUN |
| Registration service | app_server / go | register | REVIEW today; RUN once `register` has a p99 check |
| Profile cache | cache / redis | lookup | RUN: hitRate |
| Profile database | database / postgres (replicas 2) | lookup (miss), register, update | RUN; unique name and id are REVIEW |
| Id source | cache / redis counter | register | REVIEW |
| Login queue | queue / kafka | login_event (new, async) | REVIEW today; RUN once `login_event` has a lag check |
| Login counter | worker / go | login_event | same as Login queue |
| Login store | database / cassandra | login_event | same as Login queue |

Arrows: LB -> Gateway [all]; Gateway -> Profile service [lookup, update]; Profile service -> Profile cache [lookup] -> Profile database [lookup, miss]; Profile service -> Profile database [update]; Gateway -> Registration service [register] -> Id source [register] and -> Profile database [register]; Profile service -> Login queue [login_event, async] -> Login counter [login_event] -> Login store [login_event].

### Deep dives
1. **Cache and updates.** Invalidate on write (simple, the next read misses) vs write-through (always fresh, slower write); TTL as a backstop.
2. **Display names.** Unique index and retry on conflict (correct, error on collision) vs check-then-insert (race).
3. **Launch-night warm-up.** A cold cache at 40,000 rps stampedes the database; pre-warm or coalesce concurrent misses.
4. **Hot profiles.** A streamer's profile is read by everyone; replicate the key or add a short in-process cache.

### Gap
- Mirrors design 1: no update, no name-uniqueness op, no login counting, no separate registration pool, no `register` p99 check. The full design is box for box the same as design 1.

---

## Cannot be modelled with the current component types

REVIEW-only, or would need a new type or parameter:
- **Uniqueness and exclusivity:** unique codes, display names, ids across servers, one buyer per seat, one driver per ride. The sim keeps no state per key.
- **Locks and expiry:** a lock or hold with a time-to-live is not a cache (a cache short-circuits downstream on a hit); TTL expiry of holds, links and locks is invisible.
- **Ordering and time:** time-sortable ids, clock skew, last-write-wins, out-of-order points.
- **Skew:** shards, partitions and replicas spread load evenly; hot keys and ring balance are invisible.
- **Per-client fairness:** `rate_limiter` is one global rps cap that rejects rather than delays; the noisy-op trick works only because the scenario routes one op through it. Fail-open vs fail-closed is a policy.
- **Per-queue lag and priority:** `queue_lag_below` is one global p99; urgent-vs-bulk, per-zone lag, dead letters, retries with backoff and at-least-once duplicates have no representation.
- **Long-lived connections:** WebSocket or SSE push, token streaming, time to first token. Only total time or polling can be run.
- **External systems:** payment processors, push and email providers, map APIs, ffmpeg. A worker with a `serviceMs` is only a stand-in and is not a faithful box.
- **Data freshness and quality:** cache staleness, index refresh lag (reported, not asserted), suggestion trends, rollup correctness, LLM answer quality, routing accuracy, guardrails.
- **Security:** authentication, signed URLs, privacy deletion. A gateway costs time and money in the sim but its decision is invisible.
- **Cold start:** cache hit rate is static (Labs `capacityKeys` is the exception); stampedes on a cold cache are not shown.
- **Fractional paths:** "one call in a thousand goes to the allocator" can only be approximated with a cache hitRate (`fanout` must be a positive integer).
- **Multi-region, leader election, replica lag:** only `down` with a partial instance count approximates a failure.
