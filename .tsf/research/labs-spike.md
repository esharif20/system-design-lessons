# Labs spike: cache and Postgres in the browser (GH-82)

Measured 11 December 2026 on one Mac. Code: `src/labs/`, page `app/labs/spike/page.tsx` (not linked).

## Verdict

| Lab | Call | Condition |
|---|---|---|
| Cache | **Go** | Teach LFU against LRU only with popularity that shifts (see below) |
| Postgres | **Go** | Load on click, say the size on the button, show rows and pages rather than time, try a real phone first |

## How it was measured

- The spike page and both Workers bundled with esbuild, served compressed from a local static server, driven by Playwright 1.58.2: Chromium 153 at 1440x900, WebKit 26.0 at 1440x900 and 390x844.
- Cold load is a fresh browser context: click to a database that answers. Three loads on localhost, one at 10 Mbit/s with 40 ms latency.
- Also run once under `next dev` (Turbopack): both labs worked in Chromium and in WebKit at 390.
- **Not measured:** a real phone (390 WebKit is a narrow window on a desktop CPU), memory use, `next build`, a Vercel deployment.

## Cache lab

100,000 keys, Zipf s = 1, 1,000,000 requests, seed 1, second half scored. Evictions cover the whole run.

| Capacity | LRU | LFU | FIFO |
|---|---|---|---|
| 1,000 (1%) | 50.69%, 492,646 evictions | 59.42%, 406,741 | 46.52%, 533,822 |
| 10,000 (10%) | 73.80%, 254,310 | 78.55%, 213,969 | 70.15%, 289,859 |
| 20,000 (20%) | 81.28%, 172,948 | 84.33%, 149,842 | 78.06%, 203,197 |

- The research figures hold: 51%, 74% and 81% for LRU. A test pins them.
- Hit counts and evictions were identical in Chromium and WebKit.
- Time in a Worker for one policy at 1M requests, key generation included: Chromium 105 to 150 ms, WebKit 120 to 170 ms. All nine runs take about 1.3 s.
- LFU wins every row because popularity never changes in this stream. Alone, that would teach "always use LFU". A lab comparing policies needs a second stream where the popular keys move; this LFU never ages its counts, so it should then suffer.
- LFU here is exact and in-cache: a key's count is forgotten when it is evicted. Redis and Valkey sample, so label it "the real algorithm, not real Redis".

## Postgres lab

200,000 rows, `SELECT id, total_pence FROM orders WHERE customer_id = 42` (20 rows match), `EXPLAIN (ANALYZE, BUFFERS)`, PGlite 0.6.3.

| | No index | Index |
|---|---|---|
| Plan | Seq Scan | Bitmap Index Scan, then Bitmap Heap Scan |
| Rows read | 200,000 | 20 |
| 8 kB pages touched | 1,870 | 22 |
| Time, Chromium | 14 to 17 ms | 0 to 0.2 ms |
| Time, WebKit | 11 to 15 ms (one 32 ms) | 0 to 1 ms |

- Plan, rows, rows read and pages were identical across 3 runs, across every fresh load and across both browsers.
- **Do not show a speed-up ratio from one run.** The indexed query is at or below the timer's resolution (1 ms in WebKit). Show rows read and pages; if time is wanted, time a batch.

| Cold load | Localhost | 10 Mbit/s, 40 ms |
|---|---|---|
| Chromium desktop | 1.1 to 1.2 s | 4.6 s |
| WebKit desktop | 1.2 to 1.4 s | 5.8 s |
| WebKit 390 | 1.1 to 1.25 s | 6.1 s |

Then 0.5 to 0.7 s to create the rows and 0.1 to 0.15 s to build the index.

| Wire bytes | Raw | gzip | brotli |
|---|---|---|---|
| pglite.wasm | 9,465,583 | 3,378,466 | 2,652,335 |
| pglite.data | 6,298,042 | 1,858,051 | 1,073,607 |
| initdb.wasm | 299,102 | 128,432 | 108,291 |
| JavaScript (worker and chunks) | 515,281 | 141,946 | 109,093 |
| **Total** | **16.6 MB** | **5.5 MB** | **3.9 MB** |

- Chromium took brotli (3.9 MB). WebKit took gzip over plain HTTP (5.5 MB), so its throttled times are on the larger download.
- The research note's "under 3 MB gzipped" does not hold for what the browser fetches.
- Nothing from PGlite is requested until the button is pressed.

## Risks

1. **Compression on the host.** If Vercel serves `pglite.data` (`application/octet-stream`) uncompressed, the download grows by about 5 MB. Check the headers on a preview.
2. **Phones.** Memory and CPU on a real device are unknown. An old phone may be slow or lose the tab. Needs one hand test, and a plain message if the Worker dies.
3. **Production build.** Only `next dev` was tried.
4. **Dependency.** PGlite is a `devDependency`; shipping the lab moves it to `dependencies`.
5. **What it cannot show.** One connection, so no locks or contention. Times are WASM in memory, not a database server.
6. **The spike page** would be reachable at `/labs/spike` if deployed. Remove it or gate it before a release that does not mean to ship it.

## Contract fields a cache lab needs

The contracts have `hitRate` only. Proposed, all optional, on the cache component:

| Field | Meaning | Range in the spike |
|---|---|---|
| `capacityKeys` | entries the cache holds (keys, not bytes) | 1 to 1,000,000 |
| `keyspace` | distinct keys in the traffic | 1 to 1,000,000 |
| `skew` | Zipf s; 0 is uniform | 0 to 4 |
| `policy` | `lru`, `lfu` or `fifo` | |

Request count and seed belong to the lab run, not the design. The measured rate would stand in for `hitRate`; with the fields absent, `hitRate` works as now. The Postgres lab needs no design contract fields: rows, query and index are the lab's own definition.
