# GH-3: Monte Carlo, comparison and Worker

Milestone M1 (chapter 1 slice, core logic). Lane A.

`monteCarlo()` samples each profile parameter within its catalogue range per run (seeded) and fills `bands` and `samples`. `compareDesigns()` runs designs on the same seeds and fills `wins`. `src/sim/index.ts` exports a `SimEngine`. `src/sim/worker.ts` is a thin Web Worker wrapper (message in: {kind, graph, testCase, opts}; out: the result) with an in-memory cache keyed by `resultKey`.
Acceptance: same seed gives the same bands; a design with twice the app servers beats one at 90% utilisation on p99 in at least 95% of runs; 50 runs of 20k requests finish in under 5 s in Node.

Verify: `pnpm vitest run src/sim`
