# GH-1: Catalogue and analytical layer

Milestone M1 (chapter 1 slice, core logic). Lane A.

Build `src/sim/catalogue/` (one profile per id in `PROFILES`, each range with a cited source URL or book page in a `source` field) and `analyse()` in `src/sim/analytical.ts`.
- Client nodes add no service time; `inproc` edges add none on the wire.
- Profile "generic": exponential service with mean `params.serviceMs`.
- `analyse` uses Little's law, utilisation (lambda / (c * mu) per instance) and the bottleneck law. M/M/1 and M/M/c (Erlang C) closed forms where the node is a single queue.
- Utilisation >= 1 gives a warning "saturated: <node>" and marks it the bottleneck.
- Seeded RNG in `src/sim/rng.ts` (for example mulberry32 or xoshiro128**), exported for the other layers.
Acceptance: M/M/1 (lambda 80, serviceMs 10) analytical mean within 1% of 50 ms; M/M/4 (lambda 80, serviceMs 40) matches Erlang C within 1%; result validates as `SimResult`.

Verify: `pnpm vitest run src/sim`
