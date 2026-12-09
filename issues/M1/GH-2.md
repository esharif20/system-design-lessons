# GH-2: Seeded discrete-event simulation

Milestone M1 (chapter 1 slice, core logic). Lane A.

`simulate()` in `src/sim/des/`: open-loop Poisson arrivals, edge semantics exactly as in `src/contracts/graph.ts` (order groups, fanout, async, cache hitRate, `missOf`, queues with consumers and queue lag, maxQueue errors), bursts and failures from the test case, protocol costs from edge profiles, `SIM_LIMITS` request budget with `scaledDurationS`, per-op histograms, node utilisation, monthly cost.
Acceptance: deterministic for the same input; M/M/1 (lambda 80, serviceMs 10, seed 1, 200k requests, 10% warm-up) mean within 5% of 50 ms and p99 within 10% of 230 ms; M/M/4 (lambda 80, serviceMs 40) mean within 5% of Erlang C; a cache with hitRate 0.9 in front of a database sends about 10% of reads on.

Verify: `pnpm vitest run src/sim`
