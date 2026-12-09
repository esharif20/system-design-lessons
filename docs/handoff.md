# Handoff: from design to build

Written 9 December 2026, at the end of the design session. A fresh lead session starts here.

## State

- Design agreed, Q1 to Q15 all answered. Source of truth: `docs/design.md`, `docs/costs.md` and `docs/adr/0001` to `0008` (ADR 0006 accepted, including the decision to use pgvector rather than Pinecone).
- Research behind each decision: `docs/research/reports/` (3 reports) and `docs/research/notes/`.
- No code yet. There's no git repo yet; when one is created it will be public on GitHub. `.gitignore` covers `books/`, `.env*`, `node_modules/`, `.next/` and `.vercel/`.
- The books are in `~/Documents/leanring/leanring_cs/` (folder name spelt "leanring"), and all 11 are downloaded from iCloud. DDIA is copied to `books/ddia-1e.pdf`, which git ignores. AI Engineering has a text layer (about 170K words), so it doesn't need OCR.

## Next, in order

1. **UI discussion with the owner, before the build starts.** The owner will supply the design skills, the reference sites and the looks to use. Wait for them, and don't propose a direction before they arrive. Then agree the book page, the chapter explainer and the scenario screen.
2. **Secrets.** The owner creates the keys and puts them straight into Vercel environment variables (dashboard or `vercel env add`), never into chat or the repo. Never run `vercel env pull .env.local` in the main checkout: `next dev` loads `.env.local`, so the dev server would then write to the production database. Local development uses its own keys in `.env.local` and PGlite; production values go in `.vercel/prod.env` only when a command needs them (`docs/deploy.md`).
   - `ANTHROPIC_API_KEY`, with a $10 monthly spend limit in the Console.
   - `GEMINI_API_KEY`, on the paid tier (a $5 prepay).
   - The GitHub OAuth app's ID and secret, once the callback URL is known.
   - `DATABASE_URL`, from Neon through the Vercel Marketplace.
   - `RESEND_API_KEY`.
3. **Team set-up.** Following the owner's global rules: read `~/.agents/how-to-build-projects.md`, load the `hc` skill, then use `tsf` to write `plan.md`. Run it as a Herdr team: the lead plus three lane builders, each in its own git worktree and branch, outside iCloud folders. The lead uses the advisor for technical decisions and merges each lane.

## Proposed lanes for the chapter 1 slice

Agree the interfaces first, as a small `src/contracts/` package:
- the design graph: nodes with type and parameters, edges with a protocol;
- the scenario content schema: brief, fact sheet, estimate bands, reference solutions, rubric;
- the simulator result schema: metrics, bands, invariant results.

| Lane | Owns | Model | Why |
|---|---|---|---|
| A: simulator | `src/sim/` (analytical layer, seeded discrete-event simulation, Monte Carlo, catalogue, Web Worker), with tests against M/M/1 and M/M/c | Opus | Hard logic, and its accuracy claims face the public |
| B: whiteboard and content | `src/whiteboard/` (Excalidraw palette, canvas to graph, `customData` spike), the chapter and scenario pages in `app/`, `content/ddia-1e/ch01/` | Sonnet | UI built to the agreed design |
| C: AI and backend | Better Auth with GitHub, the Drizzle schema on Neon, `src/review/` (Haiku reviewer with `read_canvas`, `run_simulation` and `get_fact`, plus the Gemini grader), `src/budget/` (ledger, caps, Resend alerts, `budget.config.ts`) | Opus | Money and security |

Verification levels:
- Lane A: gate. Hidden tests come from the queueing formulas.
- Lane C budget: full. It involves money.
- Lane C reviewer: light.
- Lane B: light, with before-and-after screenshots.

## Open items

- Is Vercel Hobby's training clause limited to deployed content, or does it also cover data passing through functions? This affects the owner-only "Ask the book" feature.
- The minimum cacheable prompt length for Haiku 5.5.
- Neon's cold-start latency.
- Langfuse free-tier limits.
