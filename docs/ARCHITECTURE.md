# Architecture

What the app is and why: `docs/design.md`. Decisions: `docs/adr/`. Costs: `docs/costs.md`.

## Modules

| Path | Role | Talks to |
|---|---|---|
| `src/contracts/` | Shared types and zod schemas: design graph, components, test cases, sim results, scenarios, API bodies, money | everything |
| `src/sim/` | Simulator engine, pure TypeScript: analytical, seeded discrete-event, Monte Carlo; catalogue of profiles; Web Worker wrapper | contracts |
| `src/whiteboard/` | Excalidraw palette elements and canvas-to-graph conversion | contracts |
| `src/content/` | Loaders for `content/`. `hidden.ts` is server-only | contracts, content/ |
| `content/<book>/chNN/` | Original chapter content: explainer, scenarios, reference solutions, terms | — |
| `src/db/` | Drizzle schema and client (Neon in production, PGlite in tests) | — |
| `src/auth/` | Better Auth with GitHub; owner check | db |
| `src/budget/` | `budget.config.ts`, price table, ledger (reserve, settle), caps, alert emails | db |
| `src/review/` | Clarify answers, reviewer agent and its tools, Gemini grader, code grading | sim, content/hidden, budget |
| `app/api/` | Route handlers, one per endpoint in `src/contracts/api.ts` | auth, budget, review |
| `app/` (pages) | Book page, chapter explainer, scenario screen. Built after the UI round | contracts, sim worker, api |

## Rules

- `src/sim/` imports nothing from React, Next or the network. It runs in the browser Worker and in Node for `run_simulation`.
- Hidden scenario data (fact sheets, estimate bands, rubrics) is read only through `src/content/hidden.ts`. The browser never receives it.
- Every AI call goes through the budget ledger: reserve the worst case, call, settle the exact cost.
- Money: provider prices and sim costs are US dollars; the ledger stores integer microdollars; people see pounds (`src/contracts/money.ts`).
- Book passages never enter the repo, CI logs or traces (ADR 0008).

## Calls (M16)

The product's niche is **call it, then run it**: a learner commits a claim about their own design, and the simulator marks it.
- `src/practice/calls/`: the call ledger and calibration score. These are pure and stored in the browser under `sdm:calls`, with no database table.
- The call-it screen runs sweeps in the sim worker and reuses `src/slices/sweep.ts` and `src/slices/patch.ts`.
- Review stays optional, after the run. Code marks every rubric line a run can settle; the AI marks only the rest (ADR 0005).

## Simulator rules (M18)

These decide whether a design passes, so a problem's text, references and checks must agree with them.

**Async work and queues**
- Work sent async straight to a box is held by nothing. If that path fails, the work is lost and the request counts as an error, though its caller already had an answer. If the box is busy, the work is late.
- A queue keeps its messages while a box its consumers call is down: each message goes back and is tried again. A send into a queue that is itself down is lost.
- A queue does no work of its own. Its arrows must go to a worker or an app server, or every operation put on it fails (`src/sim/noroute.ts`).
- Lag reads as it would over the full test case, though a run is shortened to fit its request budget. Time spent waiting out an outage, and a backlog that never clears, are scaled up to full length. Handling time and short waits stay as measured (`src/sim/des/lag.ts`).
- A lag check can name one operation (`op`), and is then judged on that operation's own wait. One p99 over all the queued work hides a few urgent messages behind many slow ones.
- Queues that share a full box each get a share of it, by their consumers. The breaking point uses this to say which queue really falls behind (`src/slices/sweep.ts`).

**Who serves a request**
- An operation must reach a box that can serve it: the types in its `servedBy`, or a default for reads and writes.
- A read is served only by a box the caller waits for. One behind a queue or an async arrow does not count, as its answer never gets back.

**Outages**
- A failure can aim at the boxes an operation reaches (`op`), less the ones another operation reaches too (`notOp`), unless that is all of them. Arrows do not say read or write, so this is how a case takes down the log that `send` writes and not the preferences its workers only read. With `fromQueue` it aims at the boxes a queue hands the operation to, a worker or an app server alike.

**Limits and prices**
- A rate limiter's `rps` is what one client may send, for an operation that says how many clients share its traffic (`Operation.clients`). Operations that leave it out share one limit between them. A refused request still takes the time of its check.
- A database that does more at once costs more: above the profile's default concurrency, its instance price rises in proportion. Below it, the price stays the same.

**What the learner cannot set**
- Hit rates and service times come from the scenario's `work`, not from what is typed on the board. Every board goes through `withWork` (`src/scenario/work.ts`) before it is run, marked or submitted. A cache given a size can earn a different rate where the cache lab knows the keys, and a box on the generic profile keeps its typed service time.

**What the run cannot test**
- `reviewOnly` in a scenario lists the reference boxes that can be taken out with every check still passing, each with a reason. The reveal marks them "checked by the review". The browser does not get the list before then.
