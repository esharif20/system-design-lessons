# System Design Lessons

Learn system design from the books, with diagrams you can hover, designs you can run in a simulator and an AI reviewer that questions them.

**Live:** https://systemdesignlessons.vercel.app · how it is built: [/engineering](https://systemdesignlessons.vercel.app/engineering)

![Hover cards explaining the database, cache and queue in a chapter 1 diagram](docs/media/hover-card.gif)

## In numbers

| Number | Source |
| --- | --- |
| Retrieval recall@5: 100% with hybrid search against 92% for Gemini File Search, on 50 questions | [evals/REPORT.md](evals/REPORT.md) |
| Ablation: dropping the model-written context sentences left recall@5 at 100% (MRR 0.920 with, 0.925 without), so they were dropped | [evals/REPORT.md](evals/REPORT.md) |
| Cited claims checked with `pnpm rag:cite` on 10 December 2026: 202 (chapter 1) and 260 (chapter 2), 0 failing; 32 of them are marked as our own and not judged | [src/rag/cite/](src/rag/cite/); the CI job skips without its database secret |
| Spend caps: £6 a month and £0.50 a day, a reserve-then-settle ledger and a switch-off at 100% | [docs/costs.md](docs/costs.md), [budget.config.ts](src/budget/budget.config.ts) |
| A reviewer agent with tools that reads your design and runs the simulator on it | [src/review/reviewer.ts](src/review/reviewer.ts) |

Limits worth knowing: 50 questions on one book is a small set; the AI grader has not been validated
against human marks; live AI is switched on for the site owner only for now.

## Architecture

Next.js on Vercel with Neon Postgres and pgvector. The simulator is our own TypeScript engine and runs
in a Web Worker. Retrieval combines keyword and vector search with reciprocal rank fusion. A Claude
reviewer calls the simulator as a tool, a Gemini grader marks what code cannot, and every AI call goes
through a spending ledger.

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/design.md](docs/design.md), [docs/GLOSSARY.md](docs/GLOSSARY.md)
- Decision records in [docs/adr/](docs/adr/): for example
  [the simulator](docs/adr/0004-simulator-own-engine.md), [retrieval](docs/adr/0006-rag-hybrid-pipeline-on-neon.md),
  [the budget cap](docs/adr/0007-budget-cap-and-alerts.md) and [copyright](docs/adr/0008-book-content-and-copyright.md)

The content is original writing that uses the books' terms and cites chapter and section. No book text
is in this repository. Chapters 1 and 2 of *Designing Data-Intensive Applications* (1st edition) are
covered so far.

## Develop

```sh
pnpm install
pnpm test
pnpm dev
```

`pnpm dev` signs you in as the owner without GitHub and, with no `DATABASE_URL` set, keeps a local
Postgres (PGlite) in `.pglite/`, which is git-ignored. The first request applies the migrations;
delete the folder to start again.

- Copy `.env.example` to `.env`. Set `OWNER_GITHUB_ID` (or the dev user is signed in but not the
  owner) and the AI keys you want to use. Spending is real: calls go through the ledger and its caps
  as in production.
- Set `DEV_AUTO_SIGNIN=off` in `.env` to see the site signed out.
- Set `DATABASE_URL` to use a real Postgres instead. The dev sign-in then adds a `dev-owner` user row
  to that database, so don't point it at production.

Both apply only when `NODE_ENV` is `development` (`next dev`). Builds and tests ignore them.
