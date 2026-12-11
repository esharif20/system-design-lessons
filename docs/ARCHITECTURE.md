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
