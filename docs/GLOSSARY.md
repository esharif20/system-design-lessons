# Glossary

- **Design graph**: a design as nodes (typed components) and edges (calls with a protocol). `src/contracts/graph.ts`.
- **Typed component**: a whiteboard shape with a component type and parameters in Excalidraw `customData`. Untyped shapes are doodles and are ignored.
- **Profile**: a catalogue entry for one product of a type (Postgres, Redis, Claude Haiku), with service times, capacity and cost, each with a cited source.
- **Catalogue**: all profiles, in `src/sim/catalogue/`.
- **Operation**: one kind of request in a load profile (for example `read_timeline`, `post_tweet`), with its share of traffic.
- **Test case**: a load profile, injected failures, invariants and a seed.
- **Invariant**: a hard pass or fail check on a run (p99 below a limit, error rate, throughput, cost).
- **Band**: the 5th, 50th and 95th percentile of a metric across Monte Carlo runs.
- **Reference solution**: one of three designs per scenario, ranked worst to best, with an explanation.
- **Fact sheet**: hidden facts about a scenario; the clarify model answers only from it.
- **Estimate band**: the accepted range for one estimate (requests per second, storage, bandwidth).
- **Rubric check**: a binary statement about the reasoning that the grader marks pass or fail with a critique.
- **Session**: one signed-in attempt at a scenario that uses AI; counts towards the daily limit.
- **Ledger**: the table of AI spend. A **reservation** holds the worst-case cost before a call; **settlement** records the exact cost after it.
- **Cap**: a spend or usage limit from `src/budget/budget.config.ts`.
- **Owner**: the one GitHub account (by numeric id) allowed past caps and into owner-only features.
