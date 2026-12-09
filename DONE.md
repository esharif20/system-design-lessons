# Done: chapter 1 slice (M1 core, M2 UI)

9 December 2026. Everything below is on `main` (last commit c2c4aae). Not deployed yet.

## What works

- **Simulator** (`src/sim/`, merged in b9192dd): catalogue with cited ranges, analytical layer, seeded
  discrete-event simulation, Monte Carlo bands and design comparison, Web Worker wrapper. A hidden gate
  written from the closed forms (M/M/1, M/M/4 Erlang C, determinism, saturation, request budget, bands,
  comparison) passed 10 of 10 before merge.
- **Whiteboard** (`src/whiteboard/`): Excalidraw `customData` and arrow bindings survive save and reload
  (ADR 0003 holds, `docs/spikes/excalidraw-customdata.md`); canvas to graph with cache-aside inference;
  graph back to elements for reference solutions.
- **Chapter 1 content** (`content/ddia-1e/`): book listing, 27 terms, explainer prose and diagram data,
  two scenarios (home timeline for 50M users; LLM latency budget) with three references each. Both
  scenarios' references rank in order on the simulator. An 8-word overlap check against the book text
  found nothing copied. Citations name chapter and section; the PDF page stays internal.
- **Backend** (`src/db`, `src/auth`, `src/budget`, `src/review`, `app/api/`): Drizzle schema, GitHub
  sign-in with the owner gate read from the account row, budget ledger in microdollars (per-step
  reservation, failures settle at the reserved amount, alerts never fail a call), estimate, session,
  clarify and submit routes, the Haiku reviewer (read_canvas, run_simulation, get_fact; 3 sims and 2 fact
  lookups per turn, 25 turns per session), the Gemini grader over overall and per-component notes, and
  the structure grade computed by code against the references.
- **UI** (agreed in `docs/ui.md`): homepage with the live mini-simulation, book page (MagicBento, DotGrid,
  stats strip), chapter explainer (three columns, stepped diagrams on the real simulator, term hovers),
  scenario screen (step rail, whiteboard with inspector and drill-in, run drawer, reveal worst to best,
  reviewer chat, end screen with stars, dictation). The reveal works signed out after Submit.

## Checks

- `pnpm typecheck && pnpm test` on main; CI on every PR.
- `pnpm next build` passes with no errors; `content/` is traced into every server route.
- AI is owner only (`AI_ACCESS` in `src/budget/budget.config.ts`); the owner gate is tested through
  the real GitHub sign-up path (`src/auth/github-flow.test.ts`).
- An 8-word overlap check of every text file in `content/`, `src/` and `app/` against the book found
  nothing copied.
- Reviews (`.tsf/review/`): GH-8 owner gate (blocker fixed), GH-9 ledger (3 majors fixed), GH-11 reviewer
  (budget and limit majors fixed), UI proof pass at 1440 and 390 wide (all defects fixed).

## Not done, and why

- **Deploy**: needs the Vercel project, Neon from the Marketplace and the production OAuth callback.
- **Owner review of chapter 1 content** before it goes live (ADR 0008).
- **Reveal, review and grade screens** were checked by tests only, not in a browser with a real sign-in
  and database.
- **Not built though agreed in the ADRs** (no issue covered them): the public spend page and the daily
  Vercel usage check (ADR 0007), Langfuse traces and promptfoo in CI (ADR 0005).
- **Jury score** of the finished pages (docs/ui.md) was not run; the UI proof pass covered layout,
  type, motion, overflow and keyboard instead.
- **Owner questions never answered**, so the UI was built without them: who "Admeon" is, which "deck
  components" were meant, which parts of the other references to borrow, and whether "wrapped up" meant
  keep the stats strip (it was kept).
- **Grader** is unvalidated until the hand-labelled calibration run (ADR 0005); the UI says so.
- **Alert claim-then-send** (GH-9 review S5) can lose or double-send an alert in a crash; listed, not fixed.
- Deferred as agreed: seeded scenario variants and moving hidden files out of the public repo
  (`docs/design.md`), nested canvas inside a component, voice control of the canvas, dark theme.
