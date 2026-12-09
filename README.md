# System Design Lessons

Practise system design from the books I own. Each chapter has an explainer with interactive diagrams
and two scenarios: you clarify requirements, estimate load, draw a design on a whiteboard, run it in
a simulator, compare it with reference solutions and defend it to an AI reviewer.

Work in progress: chapter 1 of *Designing Data-Intensive Applications* (1st edition) comes first.

- Design: [docs/design.md](docs/design.md), decisions in [docs/adr/](docs/adr/), costs in [docs/costs.md](docs/costs.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), terms in [docs/GLOSSARY.md](docs/GLOSSARY.md)

The content is original writing that uses the books' terms and cites their pages. No book text is in
this repository.

```sh
pnpm install
pnpm test
pnpm dev
```

## Develop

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
