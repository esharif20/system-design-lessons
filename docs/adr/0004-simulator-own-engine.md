# 0004 Our own three-layer simulator with a component catalogue

Status: accepted, 9 December 2026

## Context
The simulator has to adapt to any change: a different database type, a protocol switch from HTTP/JSON to gRPC, an LLM call. Its results have to be fast enough for LeetCode-style comparison, and honest. No mature JavaScript simulation library exists. Breakscale (MIT) is a good discrete-event simulator, but it is about 91k lines, 3.5 months old and mostly the work of one author. It also has no LLM components, protocol costs, database profiles or isolation levels.

## Decision
Write a small TypeScript engine in `src/sim/`, with no React, run in a Web Worker. It has three layers:
1. **Analytical:** Little's law, utilisation and the bottleneck law, for live feedback while editing.
2. **Seeded discrete-event simulation:** open-loop, run on Run, for percentiles, fan-out, bursts and races.
3. **Monte Carlo** over each parameter's range, giving result bands, "B beats A in X% of runs" and sensitivity.

The variety lives in data, not code. A catalogue holds component profiles (service-time distribution, capacity, failure rate, cost) and edge profiles (serialisation CPU, wire bytes, handshake round trips, head-of-line blocking). Every range cites its source.

A correctness mode replays races and checks an operation log for oversells, lost writes and stale reads. This covers DDIA chapters 5, 7 and 9.

A test case is a load profile, injected failures, invariants and a seed. Results are cached by a hash of the diagram plus the seed.

From Breakscale we borrow the ideas only: the seeded RNG, the operation-log checker, and keeping cited specs separate from derived models. We also use it as a cross-check for our percentiles.

## Consequences
- The accuracy claim shown in the UI: rankings are reliable, absolute numbers are within roughly ±20 to 50%. Never claim better than ±10%.
- Unit tests check the engine against closed-form M/M/1 and M/M/c results.
- Each chapter adds the components it needs, so the catalogue grows with the book.
- Results computed in the browser can be forged. Once public rankings exist, the server re-runs top results from their seeds.
