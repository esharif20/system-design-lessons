# Breakscale assessment (github.com/workersio/breakscale, MIT)

Cloned shallow (depth 200) 2026-12-09, read only, no install/build run. Paths relative to repo root. Line counts via wc.

## 1. Architecture
- Discrete-event simulator. Min-heap event queue: `src/sim/engine.ts:9` (`MinHeap`), `:1026` (`heap`), pop loop `:2273-2300` (`advance(deltaMs)` pops events with `time <= target`).
- Driven in frame slices (clamped to 100 ms, `engine.ts:53`; 60k events/advance cap `:55`), so it is a DES advanced by a wall-clock-style stepper, not a tick loop. Determinism needs the same delta sequence; headless use must feed fixed deltas.
- Separable: `src/sim/` has 87 files, imports no React/DOM (grep for react/document/window/localStorage hits only comments). Pure TS. Engine imports only sibling sim files + `fdlibm.ts` (portable math, so cross-engine-identical floats).
- Already reused outside the UI: `mcp/src/design.ts`, `mcp/src/breakIt.ts` import `../../src/sim/*`; `src/breakit.worker.ts` runs a Web Worker (`useBreakSearch.ts:166`) for the failure search. Main engine runs on main thread in the app, but nothing blocks Worker use.
- No package boundary: `src/sim` is not published; consumers use relative imports from the monorepo (vendor = copy the dir).
- UI: React 19 + Vite 8, hand-written canvas (`components/Canvas.tsx` 8086 lines, `App.tsx` 6355). Also VS Code extension and MCP server.

## 2. Extensibility
- Component kinds: 34-member `NodeKind` union (`types.ts:1-34`, includes vectordb, streambroker, pubsub, lambda, cdn, ratelimiter, breaker, bulkhead, loadshedder...).
- Behaviours are code objects, not data. `behaviour.ts:1-14` states the recipe for a new kind: add to `NodeKind`, add a `defaultConfig` entry in `presets.ts`, add one behaviour object to the registry (`behaviour.ts:505-521`, split across `behaviour-{data,edge,control,store,messaging,resilience}.ts`, ~4.5k lines). "No edit to the event loop" is the claim, and `behaviour.ts:1-14` says the engine is kind-agnostic.
- Parameters are data on `NodeConfig` (`types.ts:36+`): `capacity`, `instances`, `serviceMs`, `errorRate`, `queueLimit`, `replicationLagMs` (`:301`), `lockMs` (`:580`), vector `recallTarget`/index size (`:389-397`), etc. Many fields are kind-specific on one wide interface (not a clean per-kind catalogue). Service time drawn from gamma with CV (`random.ts`).
- LLM call (tokens, TTFT, streaming): not present (grep for ttft/token cost: only rate-limiter tokens). Would be a new kind plus new `NodeConfig` fields plus new stats; moderate (~300-600 lines incl. presets/UI wiring), but streaming/TTFT does not fit a single-completion service-time model without engine hooks.
- Edge type / protocol overhead: `SimEdge` (`types.ts:665`) has only `latencyMs` (`:706`), `lossRate`, duplicate/cut faults, weight, control flag; `bandwidthRps` declared but unused (`:697`). No protocol/serialisation cost model. Adding "HTTP/1.1+JSON vs gRPC" = add fields to `SimEdge`, apply in the engine's hop path (touches engine.ts, 5806 lines).
- Profile swap (Postgres vs Cassandra vs DynamoDB) by data alone: no. Kinds are generic (`db`, `shard`, `replica`); behaviour differences (LSM vs B-tree, quorum, consistency level) are not modelled. `content/vendors/{aws,azure,gcp}.ts` is a cited pricing/vCPU catalogue mapped to capacity/serviceMs via `derive.ts` (`vendors/types.ts:12-30` calls the mapping "a MODEL"), covering managed products (RDS, DynamoDB, Redis), not behavioural profiles. Closest thing to a data catalogue, but it is cost/sizing, not engine semantics.

## 3. Outputs
- Per-node p50/p95/p99, throughput, errorRate (`types.ts:776-791`), utilisation (per instance/shard), queue depth, shed/failure reasons, goodputRps (`:1397`), staleReadRate (`:1025`), consumer lag, circuit state; system `RunTally`, history series.
- Cost: `content/vendors/cost.ts` (`costDesign`, 730 h/month) from vendor price catalogue.
- Deterministic: mulberry32 `Rng` (`random.ts:16-28`), seed in topology (`engine.ts:1210-1212`, `seed.ts`), `fdlibm` for math. Tests assert replay (`judge.test.ts`, `faults.test.ts`).

## 4. Correctness scenarios
- Yes, beyond performance: `oplog.ts` records per-request ops and checks DoubleCharge (`:827`), LostWrite, StaleRead (`:1042`), NonLinearizable (`:1150`). Goals `staleReads`/`nonLinearizable` in `challenge.ts:166-188`. Replication lag (`replicationLagMs`, search `indexLagMs`), write-behind loss on crash, unflushed writes (`durability.ts`), retry-after-timeout duplicate charges, link duplication, edge cuts (`faults.ts`: inject/cut/restore/duplicate/cut-replies), partition faults.
- Not present: transactions, isolation levels, MVCC, serialisable anomalies (grep isolation|oversell|serializab|MVCC in src/sim: nothing). Closest is `lockMs` (arithmetic lock contention, `types.ts:566-580`). A flash-sale overselling scenario (read-check-write race on stock count) would need a new per-key state model; the oplog is the right place but it has no stateful keyed store semantics (keys exist: `keys.ts`, skew/hot-key).
- Partitions are modelled as edge cuts between nodes, not a full network-partition/consensus model (no leader election, quorum).

## 5. Code quality
- Size: ~91k lines non-test TS/TSX in src (plus ~49k test lines, 226 test files). `src/sim` alone ~25k+ (engine 5806, presets 3945, types 1969, behaviours ~4.5k, oplog 1411, judge 1050, breakit 1523).
- Tests: extensive vitest (sim tests, faults, durability, judge, blocking), Playwright visual tests, CI (ci.yml, codeql). Heavy comments and documented invariants.
- Activity: first commit seen 2026-08-28, latest 2026-12-09; 213 commits in the last 30 days (shallow clone, depth 200 so counts are lower bounds). Contributors in clone: Yash Bavadiya 316, dependabot 35, Varun S G 11, MayurK-cmd 8, kevin 6. Effectively one dominant author, ~3.5-month-old project, fast churn (API unstable).
- Caveat: stars (~2.6k) not verified here; no network query to GitHub API.

## 6. Verdict: borrow ideas, do not fork the engine (unless scope is "performance only")
- Why not fork: engine.ts is 5.8k lines with 34 kinds welded to `NodeConfig`; no package boundary; fast-moving single-author code; dependencies on UI-oriented types (snapshots, history at 10 Hz). Our needs (LLM TTFT/token cost, protocol edge costs, DB behavioural profiles, isolation-level anomalies) are exactly the four gaps: none are data-only; each needs engine-path edits. Tracking upstream while patching engine.ts is a merge burden.
- Worth borrowing (read, reimplement): seeded mulberry32 + fdlibm determinism; min-heap DES with per-event budget cap; behaviour registry pattern (admit/route/complete hooks, `behaviour.ts:1-60`); oplog + checker design (DoubleCharge, LostWrite, StaleRead, NonLinearizable) as the template for our correctness scenarios; vendor spec vs derived-model separation (`vendors/types.ts`); MaxServiceMs/NaN guards (`random.ts:3-13`); gamma service times with CV.
- Effort estimate (my estimate, not measured):
  - Adapt: vendor `src/sim` (~25k lines + dependency on `presets`/types), learn it (2-4 days), headless wrapper + Worker (1 day), add LLM kind (2-3 days), edge protocol costs (1-2 days), DB profile layer (3-5 days, new semantic work), isolation/overselling model (5-8 days, new work either way). About 2-3 weeks, plus carrying a 25k-line codebase we did not write and a diverging upstream.
  - Custom ~500-line core (analytical M/M/c-style formulas + seeded DES with heap, profile catalogue as JSON, edge overhead as data, keyed-store correctness scenarios): about 1-2 weeks for the first version including the correctness scenarios, which we would write regardless. Fidelity is lower than Breakscale on retries, breakers, queues, autoscaling; that is the cost.
- Recommendation: write own small engine; use Breakscale as reference and as a cross-check oracle (run equivalent topology in the live app and compare percentiles). Revisit forking only if the app's scope becomes "retry storms / breaker / autoscaler performance" rather than correctness and component-profile practice.
- Not verified: engine run behaviour (nothing was executed), claimed stars, whether `advance()` replay is identical for different delta sequences.
