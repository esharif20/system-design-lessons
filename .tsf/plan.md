lane a: GH-1 GH-2 GH-3
lane b: GH-4 GH-5 GH-6 GH-7 GH-12
lane c: GH-8 GH-9 GH-10 GH-11 GH-21
lane d: GH-13 GH-14 GH-15 GH-16
lane e: GH-17 GH-18 GH-19 GH-20
lane f: GH-22
lane g: GH-23
lane h: GH-24 GH-27 GH-30 GH-35 GH-39 GH-40 GH-42 GH-42b GH-43
lane i: GH-25 GH-27(parts 3-4)
lane j: GH-26 GH-29 GH-36 GH-41 GH-47 GH-50 GH-53
lane p: GH-44 GH-45 GH-46
lane s: GH-48 GH-48b
lane l: GH-49
lane w: GH-54 (1 6 7 8) (done)
lane r: GH-55 (done)
lane y: GH-54 (2 3 4 5) (done)
lane x: GH-54 (9 10) (done)
lane u: GH-51 GH-50(ch1 WEAK) (done)
lane v: GH-52 (done)
lane k: GH-28
lane z: GH-56 (done)
lane b2: GH-57 GH-58 (done)
lane b3: GH-64 GH-68 (done)
lane b4: GH-72 (done)
lane m9: GH-59 GH-62 GH-65 GH-66 GH-67 GH-70-fixes (done)
lane q: GH-61 GH-60 GH-63 GH-69 GH-70 GH-71 (done)
lane L: GH-73 GH-74 (done)
lane c2: GH-75 (done)
lane k: GH-76 GH-77 (done)
lane c3l: GH-78 (done)
lane c3s: GH-79 (done)
lane story: GH-81 (pilot; then ch1 rest, ch2, ch3 after owner/Neon review)
lane lab: GH-82 (spike)
lane pw: GH-83 GH-87 Neon fixes (done), GH-89
lane pi: GH-84 GH-85 (done)
lane labs: GH-86 (done) GH-88
lane r: GH-31 GH-34 GH-32 GH-33
lane s: (moved to lane r)
lane t: GH-37 (carried by builder h, t1hn)
skills a: backend
skills c: ai
skills d: frontend motion landing
skills e: frontend motion polish
skills h: frontend motion polish
skills i: frontend polish
skills j: frontend
skills k: frontend motion landing
skills z: frontend motion polish
skills b2: frontend
skills m9: none
seat m9: lane-builder (hard logic: classifier, CI claim harness)
skills q: frontend motion landing
seat b2: lane-builder (probe contract becomes the M9 approach-feedback engine)
seat r: lane-builder (book data access rules, spend, retrieval logic)
skills r: backend ai
skills s: ai
seat t: lane-builder (simulator semantics for six new components)
seat j: Neon (agy, Gemini 4 Neon) at the owner's request; GH-36 continued by lane-builder (Opus) after Neon hit its 5-hour quota
seat h: lane-builder (the signature visual the redesign stands on)
seat f: lane-builder (auth: an owner bypass that must never reach production)
seat a: lane-builder (hard logic: discrete-event engine whose accuracy claims are public)
seat c: lane-builder (money and auth: ledger, caps, owner gate)
review: GH-76
skills L: frontend motion
seat L: lane-builder (carries the contract UI on the 465-line ChapterLesson; book faithfulness)
skills c2: none
skills c3l: none
seat c3l: lane-builder (book faithfulness, 141 items)
skills c3s: frontend motion
seat c3s: lane-builder (new scene kit primitives, the signature visual)
skills k: frontend
review(old): GH-9 GH-8 GH-11

# Plan: chapter 1 slice, core logic (M1)

UI pages are not in M1. They start as lane d after the owner agrees the UI (book page, explainer,
scenario screen). Issues: `issues/M1/GH-n.md`. Repo: https://github.com/esharif20/system-design-lessons (public).

## Landing: one PR per lane

- First `git merge main` (CI was added after your branch was cut).
- After your first green commit: `git push -u origin lane/<l>`, then `gh pr create --base main --head lane/<l>`
  with a body of exactly `## Why`, `## What`, `## Verification` (real check status, plain prose).
- Push each green issue commit; send the Lead `lane <l> ready <sha>` when an issue is done. The Lead merges.
- Force-push only your own lane branch, with `--force-with-lease`. CI logs must never contain book text.

## M3: redesign, full chapter, dev sign-in (issues/M3/)

- lane f owns `src/auth/**`, `src/db/**`, `app/api/me/**`, `README.md`.
- lane g owns `content/ddia-1e/ch01/lesson.md` (new) and nothing else; the explainer.mdx stays until scenes replace it.
- lane h owns `src/scene/**`, `src/explainer/model.ts` (+ test), `content/ddia-1e/ch01/diagrams.json`, `content/ddia-1e/ch01/scenes/**`, and the `?scene=` flag in `app/books/[book]/[chapter]/page.tsx`.
- lane i owns `src/scenario/**`, `src/whiteboard/**`, `app/books/[book]/[chapter]/[scenario]/**`; it reads scene-kit tones from the spec, not from src/scene.
- lane j owns `src/ui/Nav.tsx`, `src/ui/Footer.tsx`, `src/ui/links.ts`, `src/ui/Nav.test.tsx`, `app/layout.tsx`, `src/book/**`, `app/books/[book]/page.tsx`.
- GH-27 adds to lane h: `src/explainer/**`, `app/books/[book]/[chapter]/page.tsx`, `content/ddia-1e/ch01/**` except lesson.md.
- GH-27 split: lane i builds parts 3-4 (reliability; thinking about data systems and maintainability) in `content/ddia-1e/ch01/scenes/{reliability,datasystems,maintainability}.ts` and new primitive files `src/scene/primitives/<new>.tsx` only; lane h keeps every existing src/scene file and the chapter tree wiring, and adds i's scenes to the tree.
- GH-29 (lane j, Neon) and GH-30 (lane h) own the files listed in each issue; label placement vs typography split as stated there.
- lane k owns `app/page.tsx`, `src/home/**`; reads src/scene and src/ui/bits.

## M2: chapter 1 UI (issues/M2/)

Design source: docs/ui.md (agreed with the owner). Lanes a and b are finished; their builders were
re-briefed. UI lanes may run `pnpm next dev` for screenshots, lane d on port 3001 and lane e on 3002,
and stop it when done; still no `next build`.

- lane d owns: `app/globals.css`, `app/layout.tsx`, `app/page.tsx`, `app/styleguide/**`,
  `app/books/[book]/page.tsx`, `app/books/[book]/[chapter]/page.tsx`, `src/ui/**`, `src/home/**`,
  `src/book/**`, `src/explainer/**`, `public/**`
- lane e owns: `app/books/[book]/[chapter]/[scenario]/**`, `src/scenario/**`; may add new files (never
  edit existing ones) under `src/ui/bits/`. Uses lane d's tokens from app/globals.css.
- lane c adds GH-21 and takes back `src/review/grader*.ts`, `app/api/grade/**`.

## Every builder, first

- `pnpm install --offline` in your worktree. Next 16, React 19.3, AI SDK 7, zod 4, vitest 5 and
  drizzle 0.45 are newer than you remember: read the docs in `node_modules/<pkg>` before using an API
  (`node_modules/next/dist/docs/` for Next).
- Run only your lane's verify command. Never `next build` or `next dev` (16 GB Mac, three builders).
- `package.json`, `pnpm-lock.yaml`, `src/contracts/**`, `app/layout.tsx`, configs: Lead only. Need a
  dependency or a contract change? `hc send` the Lead one line and build against your proposal.
- No secrets anywhere. Tests run offline: mock models (`ai/test`), PGlite, mocked Resend.
- UK spelling in prose, comments and content.

## Issues

| Issue | Acceptance (full text in issues/M1) | Verify |
|---|---|---|
| GH-1 | catalogue with cited ranges; `analyse()`; M/M/1 and M/M/c within 1% | `pnpm vitest run src/sim` |
| GH-2 | seeded DES; edge semantics as in graph.ts; M/M/1 mean 5%, p99 10%; request budget | `pnpm vitest run src/sim` |
| GH-3 | Monte Carlo bands and samples, compareDesigns, Worker wrapper, result cache | `pnpm vitest run src/sim` |
| GH-4 | spike: customData on shapes and arrows and bindings survive save and reload; docs/spikes note | `pnpm vitest run src/whiteboard` |
| GH-5 | `canvasToGraph`, `createComponent`, `graphToElements`; round trip by graphHash; cache-aside inference | `pnpm vitest run src/whiteboard` |
| GH-6 | book.json, terms, home-timeline scenario (public + hidden), three references | `pnpm vitest run src/content` |
| GH-7 | llm-latency-budget scenario, explainer.mdx with three Diagram placeholders, diagrams.json | `pnpm vitest run src/content` |
| GH-8 | Drizzle schema, Neon/PGlite client, Better Auth GitHub, isOwner, /api/me | `pnpm vitest run src/db src/auth app/api/me` |
| GH-9 | budget config, price table, atomic reserve/settle in microdollars, alerts once per threshold | `pnpm vitest run src/budget` |
| GH-10 | estimate/session/clarify/submit routes, code grading, no band leaks | `pnpm vitest run src/review app/api` |
| GH-11 | Haiku reviewer with read_canvas, run_simulation, get_fact; attempt first; streamed | `pnpm vitest run src/review app/api` |
| GH-12 | Gemini grader, binary rubric checks, validated: false | `pnpm vitest run src/review app/api` |

Lane A gate: the Lead holds hidden tests outside the repo, from the closed forms: M/M/1 lambda 80/s,
serviceMs 10 (mean 50 ms, p99 230.3 ms); M/M/4 lambda 80/s, serviceMs 40 (Erlang C). DES: seed 1,
200k requests, 10% warm-up, mean within 5%, p99 within 10%. Analytical within 1%. Test graphs:
client (browser) -> app_server (generic, instances 1, concurrency 1 or 4) over an `inproc` edge.

## Files each lane owns

- lane a: `src/sim/**`
- lane b (finished): `src/whiteboard/**`, `src/content/**`, `content/**`, `docs/spikes/**`
- lane c: `src/db/**`, `src/auth/**`, `src/budget/**`, `src/review/**`, `app/api/**`, `drizzle/**`,
  `drizzle.config.ts`, `docs/costs.md`
- Lead: `src/contracts/**`, `package.json`, `pnpm-lock.yaml`, configs, `app/layout.tsx`, `docs/` except
  spikes and costs, `issues/**`, `.tsf/**`

## Shared contract (src/contracts/, read it, don't copy it)

- `components.ts`: `COMPONENT_TYPES` (client, load_balancer, app_server, cache, database, queue,
  llm_call), `PROFILES` per type ("generic" = exponential with mean `serviceMs`), `ComponentParams`
  zod per type, `PROTOCOLS` (inproc, http1_json, grpc).
- `graph.ts`: `DesignGraph {version 1, nodes, edges}`; edge semantics in the comment above
  `GraphEdge` (order groups, fanout, async, cache miss path, `missOf` for cache-aside, queue lag);
  `graphHash(g)` (parses, ignores labels and order), `resultKey(g, testCase, seed)`, `cyrb53`.
- `sim.ts`: `TestCase {id, label, load {rps, durationS, warmupS, operations (shares sum to 1), burst},
  failures, invariants, seed}`; `SimResult` (ops metrics with histogram, nodes with utilisation and
  bottleneck, monthlyCostUsd, queueLagMs, invariants, bands, samples, scaledDurationS, warnings);
  `SIM_LIMITS` (browser 200k requests, server 50k); `SimEngine` (analyse, simulate, monteCarlo,
  compareDesigns); `opts.seed` overrides `testCase.seed`; invariant without `op` = worst op.
- `scenario.ts`: `ScenarioPublic` (scenario.json) and `ScenarioHidden` (hidden.json: facts, estimate
  bands, rubric); `Book`, `Terms`, `PageRef`. Scenario id `<book>.<chapter>.<slug>`.
- `api.ts`: routes and bodies; `ERROR_STATUS` codes (auth_required 401, owner_only 403, daily_limit
  429, global_cap 429, budget_exhausted 503, upstream_error 502).
- `money.ts`: `USD_PER_GBP` 1.305, `usdToGbp`, `formatGbp`. Ledger stores integer microdollars.

## Code map

| File | Role | Key exports |
|---|---|---|
| `src/contracts/graph.ts` | design graph | `GraphNode` :6, `GraphEdge` :29, `DesignGraph` :45, `graphHash` :83, `resultKey` :90 |
| `src/contracts/sim.ts` | sim types | `TestCase`, `SimResult`, `SIM_LIMITS`, `SimEngine` |
| `src/contracts/scenario.ts` | content schemas | `ScenarioPublic`, `ScenarioHidden`, `Book`, `Terms` |
| `src/content/index.ts` | public loaders | `loadBook`, `loadTerms`, `loadScenario(id)`, `parseScenarioId` |
| `src/content/hidden.ts` | server-only loader | `loadHidden(id)` |
| `src/test/server-only-stub.ts` | vitest alias for `server-only` | — |
| `vitest.config.ts` | tests in `src/**` and `app/**`, `.tsf` excluded | — |

## Cross-lane seams

- Lane C's `run_simulation` and code grading import `SimEngine` from `src/sim/index.ts`. Until lane A
  lands, C uses a stub implementing `SimEngine` in `src/review/simStub.ts` and swaps the import after.
- Lane C reads scenarios only through `src/content` loaders. Lane B's content lands before C needs
  real data; C's tests use fixtures under `src/review/__fixtures__/`.
- A reference design the contract can't express: tell the Lead; don't widen the schema yourself.

structure:
- Pure logic in `src/<area>/`, thin route handlers in `app/api/<route>/route.ts` that parse with the
  contract's zod schema, call one service function and map `ApiError` to `ERROR_STATUS`.
- Services take their dependencies as parameters (db, model, clock, mailer) so tests pass PGlite,
  `MockLanguageModel` and a fake clock; no module-level singletons except `src/db/index.ts`.
- `src/sim/` has no imports outside `src/contracts/` and itself.
- One test file next to each module (`x.ts`, `x.test.ts`).

prose:
- UK spelling ("utilisation", "serialise", "colour"), plain words, no puffery.
- Commit subject: `GH-n: <what changed>` in the imperative, then one line on why if not obvious.
- Comments say why, not what; cite the source for every catalogue number (URL or "DDIA 1e p. N").
- Content in `content/` is original writing in a teaching voice: short sentences, the book's terms
  word for word, page citations, never a copied sentence.
- docs/costs.md: one row per new service or model call before it ships, in pounds with the dollar
  price beside it.

## M4: RAG before chapter 2 (issues/M4/)

- lane r owns `src/rag/**`, `src/budget/**` (purpose and price additions for M4), `src/db/{schema.ts,local.ts,testing.ts}`, `drizzle/0004_*`, `app/ask/**`, `app/api/ask/**`, package.json scripts `rag:*` and the pglite-pgvector dependency.
- lane r (from lane s) also owns `evals/**`, `src/rag/eval/**`, `src/rag/cite/**`, `.github/workflows/*` (the citation step).

### M4 contract (src/rag/types.ts, lane r writes it first)

```ts
export type Chunk = { id: string; book: string; chapter: number; section: string; pageStart: number; pageEnd: number;
  printedPage?: string; text: string; context: string };            // pages are PDF pages, as PageRef.page
export type Hit = Omit<Chunk, "context"> & { score: number; rank: number };
export type RetrieveOpts = { book: string; chapter?: number; k?: number; mode?: "hybrid" | "keyword" | "vector" };
export interface Retriever { retrieve(query: string, opts: RetrieveOpts): Promise<Hit[]> }
export const RRF_K = 60;
```
Table `book_chunk(id text pk, book text, chapter int, section text, page_start int, page_end int, printed_page text,
text text, context text, embedding halfvec(768), tsv tsvector generated from context || ' ' || text)`.
Book text lives only in the database and in /private/tmp/sdm-book; never in files, logs, CI or traces.

### Grounding chapter 2+ in the book (search_book, for every content lane)

Before writing a chapter, ground every claim in retrieved passages through the `sdm-book` MCP server:

- Register it once from the repo root: `claude mcp add sdm-book -- pnpm -s --dir <repo root> rag:mcp`
  (`-s` keeps pnpm's banner off stdout, which carries the protocol).
- Tool: `search_book(query, book, chapter?, k?)`, hybrid search, returns passages with chunk id,
  chapter, section and PDF pages.
- It reads `.pglite-rag/` at the repo root (`RAG_PGLITE_DIR`), or Neon when `DATABASE_URL` is set.
  Index a book once with `pnpm rag:ingest <book> --yes` (prints an estimate first; resumable).
  `pnpm rag:ask "<q>"` does the same search in the terminal.
- Public content cites by chapter and section only (ADR 0008 amendment). Never cite a PDF page, and
  never copy passages into content, fixtures, logs or commits.

## M6: chapter 2, Data Models and Query Languages (issues/M6/)
Owner decision 9 Dec 2026: practice graded by cost counts + requirements + AI reviewer (GH-42, ADR 0009), not the queue simulator.
Lane h owns content/ddia-1e/ch02/{lesson.md,chapter.ts,terms.json,scenarios/**}, src/contracts/scenario.ts, src/sim/counts.ts, docs/adr/0009*.
Lane j owns content/ddia-1e/ch02/scenes/** and src/scene/** (kit additions).
Checklist for both: ~/dev/projects/system_design_maxing.hidden/ch02-outline.md (outside the repo; never copy it in).

Lane p (GH-44) owns src/scenario/{ScenarioShell,SplitView,BriefPanel,LoadScene,ClarifyPanel,EstimatePanel}.tsx. Skills p: frontend (impeccable, better-layout, DESIGN.md).
Lane p (GH-45) also owns src/scenario/{BoardScreen,Whiteboard,Palette,componentMeta}.tsx and src/whiteboard/kit.ts. Lane h (GH-42b) owns src/scenario/board.ts, src/whiteboard/{toGraph,palette,types}.ts and new data-model files.

## M7: marking and linking (issues/M7/)
review: GH-48
Lane s (Opus) GH-48 owns src/sim/**, src/contracts/{sim,scenario,components}.ts (additive), ch01 scenario.json servedBy, src/scenario/RunResults.tsx. Lane l (Sonnet) GH-49 owns src/explainer/**, src/scenario/** except RunResults.tsx and board.ts. Lane j keeps src/scene/** incl. ChapterLesson.tsx.

## GH-51 (lane u)
Owns src/scenario/RunDrawer.tsx, src/scenario/RunResults.tsx, src/scenario/Whiteboard.tsx and their tests, plus the invariant evaluator in src/sim only if part 3 needs it. Lane j owns content/ and src/scene/. skills u: frontend

## GH-52 (lane v)
Owns app/page.tsx, app/layout.tsx, app/books/**/page.tsx (layout wrappers), src/home/**, app/globals.css layout tokens. skills v: frontend

## GH-53 (lane j)
Adds src/book/ChapterList.tsx and content/ddia-1e/ch0*/scenes/map.ts to lane j. GH-52 (lane v) also covers the shelf cover affordance (src/home).

GH-52 lane v also owns: src/scenario layout files (ScenarioShell, BriefPanel, LoadScene; not RunDrawer, RunResults or Whiteboard), src/book/** except ChapterList.tsx, and src/scene/ChapterLesson.tsx plus scene.css (layout only).
GH-52 lane v also owns src/ui/Nav.tsx and Footer.tsx (frame width token).

GH-50 split, 10 Dec 2026. Lane u takes the remaining chapter 1 WEAK steps: 1.02 1.04 1.07 1.08 1.09 1.13 1.18 1.24 1.29 1.31 1.33 1.35 1.36 1.37 (content/ddia-1e/ch01/scenes/**, plus new files it adds under src/scene). Lane j keeps the existing src/scene files and does GH-53, then the chapter 2 WEAK steps: 2.03 2.10 2.16 2.21 2.24 2.30 2.32 2.35 2.38.
10 Dec: GH-52 round 2 for lane v: src/scenario/BoardScreen.tsx, Palette.tsx, src/book/ChapterList.tsx (moved from lane j).
10 Dec: lane v also owns the control offsets in src/scenario/Whiteboard.tsx (PR #81 fix).

## GH-54 (Neon M7 findings)
Lane w (Opus): src/scene/ChapterLesson.tsx, Scene.tsx, scene.css, camera.ts, fit.ts and the src/ui glossary term. Lane y: src/scene/TimeBars.tsx, timebars.css, legend.ts, tones.ts, ChapterMap.tsx, content/ddia-1e/ch0*/scenes/** and src/book/ChapterList.tsx. Lane x: src/scenario/Whiteboard.tsx, board.ts, src/home/** and app/globals.css. skills w,y,x: frontend

## GH-55 (lane r)
Owns src/whiteboard/** and src/scenario/Whiteboard.tsx and board.ts. skills r: none

## M8: make it ours (issues/M8/)
GH-56 (lane z, lane-builder-standard): hover-to-explain on scenes and chapter maps. Owns src/scene/**, src/explainer/TermHover.tsx (read only), content/ddia-1e/*/scenes/**, content/ddia-1e/*/chapter.ts (map entities only). Contract: `Entity.explain?: { line; why: string[]; ref }`.
GH-57 GH-58 (lane b2, lane-builder): Break it probes, predict then run. Owns src/contracts/{scenario,sim}.ts (Probe only), src/scenario/Run*.tsx, runs.ts, simClient.ts, new src/scenario/{BreakIt,Predict}*.tsx, src/scenario/view.ts, src/sim/probe*.ts, src/review/{reviewer,submit}.ts (prediction context), content/ddia-1e/ch01/scenarios/*/scenario.json (probes).
review: GH-57 GH-63 GH-66

## M9: pattern catalogue thin slice (issues/M9/), owner yes 10 Dec 2026 (memory: sdl-learning-direction)
GH-59 (lane m9): owns src/contracts/problem.ts, src/problems/**, content/patterns.json, content/problems/**. Imports Probe (src/contracts/scenario.ts) and applyProbe (src/sim/probe.ts) from lane b2.
GH-61 then GH-60 (lane q): owns README.md, docs/media/**, app/engineering/**, app/practice/**, src/practice/**, src/ui/Nav.tsx (link only). Composes Run*.tsx, never edits them.
GH-63 (lane q): owns src/db/schema.ts (+ migration 0007), src/progress/**, app/today/**, app/api/progress/**, docs/costs.md (one line). Wires attempts into app/practice/** (its own) and the capstone submit call in BoardScreen.tsx (one call).
GH-64 (lane b2, builder-b2): app/practice/** and src/practice/** move from lane q to b2 once #91 lands; q2 exposes recordAttempt() in src/progress for b2 to call. GH-65 (lane m9): its own files.
GH-66 (lane m9): src/sim/** (des, analytical, components), content probes/claims that the fix moves.
GH-67 (lane m9): src/tutor/**, app/api/tutor/**, content/problems/** (explainChecks), evals/TUTOR.md, docs/costs.md (tutor lines).
GH-69 (lane q): src/explainer/** and its page wiring in src/scene/ChapterLesson.tsx and src/book/**; exports lessonsFor for lane b3.
GH-70 (lane q): src/rag/cite/**.
GH-71 (lane q, worktree q4): src/whiteboard/kit.ts, palette.ts, src/scenario/Whiteboard.tsx.
GH-72 (lane b4): src/scenario/RunResults.tsx, Histogram.tsx.

Released 10 Dec 2026: main c297f06 to production; migrations 0006 and 0007 applied to prod Neon first.

## M10: chapter interactivity (issues/M10/), owner yes 10 Dec 2026 ("yes build 1-3")
Contract on main (scaffold): src/scene/types.ts `WhatIfSpec`/`WhatIfOption`/`PredictSpec`/`Cited`, StepState `whatIf`/`predict`; src/scene/bind.ts `bindWhatIf` (option = Partial<ViewSpec> over the step, same metrics; chips replace when given; note filled); cite extractor claims `whatif:<scene>:<step>:<opt>` (ref or ours) and `predict:<scene>:<step>` (ref). Lesson models are closed-form (src/explainer/model.ts), not the DES: "Break it" in lessons = `down`/cut links/flags with only numbers the model has.
GH-73 GH-74 (lane L, lane-builder): owns src/scene/ChapterLesson.tsx, src/scene/scene.css, src/scene/bind.ts, src/scene/types.ts (additions only, tell the Lead), new src/scene/{WhatIf,Predict}*.tsx, content/ddia-1e/ch01/**. Gate: send the Lead the ch1 step list (step, options, sections; predict questions) before authoring. Verify `pnpm vitest run src/scene src/rag/cite && pnpm tsc --noEmit`; cite --chapter 1 zero unsupported/wrong_section; overlap.py clean.
GH-75 (lane c2, lane-builder-standard): owns content/ddia-1e/ch02/** only. Same gate. Verify `pnpm vitest run src/scene content src/rag/cite && pnpm tsc --noEmit`; cite --chapter 2.
GH-76 GH-77 (lane k, lane-builder-standard): owns src/scenario/{SplitView,compare,ReadOnlyBoard,ReadOnlyLoader,LoadScene}*, BoardScreen.tsx (the SplitView props line only), src/scenario/boardFonts.ts + ~3 lines in src/scenario/Whiteboard.tsx (GH-77: fonts measured before Virgil loads), src/practice/{Reveal,ApproachCard,ProblemBoard}.tsx and feedback.worker.ts (GH-76 compare on /practice approaches, same case + seed). Verify `pnpm vitest run src/scenario app/practice && pnpm tsc --noEmit`.
Cite (from a worktree): M=~/dev/projects/system_design_maxing; (set -a; . $M/.env; . $M/.vercel/prod.env; set +a; $M/node_modules/.bin/tsx src/rag/bin.ts cite --chapter N --yes --max-gbp 1). Copy check: cd /private/tmp/claude-501/s/463401490726/scratchpad && python3 -I overlap.py book/ddia.txt <files>. Book passages never in the repo, CI logs or commits.

M10 released 10 Dec 2026: main e3faaa2 to production (no migrations).

## M11: chapter 3, Storage and Retrieval (issues/M11/), owner "start chapter 3" 10 Dec 2026
Checklist: ~/dev/projects/system_design_maxing.hidden/ch03-outline.md (T1-T141, S1-S11, PR1-PR10, hard parts). Never copy it into the repo.
Lesson step ids (fixed; titles free). Scenes bind `covers` to these:
- 1 Data structures that power your database: 1.1 the simplest database (bash log), 1.2 an index trades write speed for reads
- 2 Hash indexes: 2.1 a hash map of byte offsets, 2.2 segments and compaction, 2.3 deletes, crashes, partial writes, concurrency, 2.4 why append-only, and the limits
- 3 SSTables and LSM-trees: 3.1 sorted segments, 3.2 merging, 3.3 a sparse index, 3.4 the memtable, 3.5 LSM-tree and Bloom filters, 3.6 compaction strategies
- 4 B-trees: 4.1 fixed-size pages, 4.2 a lookup, 4.3 a page split, 4.4 crash safety (WAL, latches), 4.5 optimisations
- 5 Comparing B-trees and LSM-trees: 5.1 write amplification, 5.2 where LSM wins, 5.3 where LSM hurts
- 6 Other indexing structures: 6.1 secondary indexes, 6.2 values in the index (heap, clustered, covering), 6.3 multi-column, 6.4 full-text and fuzzy, 6.5 keeping everything in memory
- 7 Transaction processing or analytics: 7.1 OLTP versus OLAP, 7.2 data warehousing, 7.3 stars and snowflakes
- 8 Column-oriented storage: 8.1 store by column, 8.2 compression, 8.3 memory bandwidth and vectorised processing, 8.4 sort order, 8.5 writing, 8.6 data cubes and materialised views
- 9 Summary: 9.1
GH-78 (lane c3l, lane-builder): owns content/ddia-1e/ch03/{lesson.md,terms.json}, (book.json ch3 stays "coming"; the Lead flips it to "live" and its content.test at release). Verify `pnpm vitest run src/content src/rag/cite`.
GH-79 (lane c3s, lane-builder): owns content/ddia-1e/ch03/{scenes/**,chapter.ts}, src/scene/** (sole owner), src/scene/chapters.ts. Gate 1: primitive list before kit work. Gate 2: what-if/predict list before authoring. Verify `pnpm vitest run src/scene src/rag/cite && pnpm tsc --noEmit`.
GH-80 (held): storage count model + PR1-PR10; extends src/sim/counts.ts and ModelBoard; waits on the owner's choice for the third builder.
Cite ch3 once per landing (first run uncached, up to ~50p). After both land: independent faithfulness audit (Opus, report in .hidden/), one Neon pass, then ask the owner before production.

M11 released 11 Dec 2026: main 4d58467 to production (chapter 3 live, Safari arrow-key crash fix, practice reveal fix, folded book passage).

## M12: practice premium, story pass, labs (issues/M12/), owner yes 11 Dec 2026 (1-5) and "do the same rewrite for chapter 2"
Contract on main: AttemptInput.hints?: 0..5 (src/progress/types.ts); lesson "In this model" sentences are ours (cite extractor).
GH-81 (lane story, lane-builder): content/ddia-1e/ch01/** (pilot sections 1-2), then the rest of ch01, ch02, ch03 once the pilot is approved (Lead + Neon review).
GH-82 (lane lab, standard): src/labs/**, app/labs/spike/** (unlinked). Spike only.
GH-83 (lane pw, lane-builder; skills frontend): app/practice/[id]/**, src/practice/{ProblemBoard,ModelBoard,ApproachCard,Reveal,Tutor,PredictQuestion,SpotQuestion,Limits,Prose,attempts,showApproaches}* and new src/practice/workspace/**. Composes src/scenario/*, never edits it.
GH-84 GH-85 (lane pi; skills frontend): app/practice/page.tsx, src/practice/{Catalogue,roadmap,filter,progress,data}*, app/today/**, src/progress/**, src/db/schema.ts, drizzle/0008*, app/api/progress/**.
Neon (agy template neon) reviews each UI landing and the story pilot: content flow, formatting, layout at 1440/390.
GH-86 (lane labs, lane-builder; skills frontend motion): src/labs/**, app/labs/**, new src/practice/lab/** (lab panels; pw wires the inspector button in its own files after landing, or labs adds one prop), content/problems/** (new P6 problems PR1-PR10 with lab.pg, from the hidden ch3 outline; plus lab.cache on caching problems), content/patterns.json (P6 live). Contract on main: cache capacityKeys/policy, Problem.lab. Never src/sim defaults; run the hidden sim gate.
GH-86 later (deferred 11 Dec 2026, Lead): PR1 play-counter, PR3 write-heavy-ingest, PR7 fruit-or-candy, PR9 session-store, PR10 compaction-tail (LSM, column store, in-memory: Postgres cannot show them), PR4 absent-keys (Postgres bloom is a signature index, not a per-SSTable filter), PR2 part (b) map rectangle (no second honest Postgres approach; the restaurants lab table exists). Shipped: range-scan, size-the-btree, which-index-holds-the-row, daily-store-dashboard (grading "lab").
GH-88 (lane labs, 11 Dec 2026): LSM engine lab (src/labs/lsm.ts) ships PR3 write-heavy-ingest, PR4 absent-keys, PR10 compaction-tail. Still later: PR1 play-counter (a hash-indexed log, not an LSM-tree: the engine would show the wrong structure), PR9 session-store (in-memory: nothing for this engine to count), PR7 fruit-or-candy (column store), PR2 part (b).
GH-87 (lane pw): src/contracts/scenario.ts (ScenarioHidden facts tag/assume, followUps), content/ddia-1e/ch0{1,2}/scenarios/**, src/scenario/** clarify/reason/review steps, src/practice/workspace/** drawer follow-up. Story lane must not touch scenarios/.
GH-87 cite ch1 329/0, ch2 298/0 (Lead, 11 Dec).
M12 released 11 Dec 2026: main 15e7f05 to production; migrations 0008 (attempt.hints) and 0009 (ai_session.clarify_done_at, owner yes 11 Dec) applied to prod Neon; pglite assets served brotli (3.9 MB), Postgres lab ready in 4.4 s live. Later: PR1 play-counter, PR7 column store, PR9 session-store; real-phone test of /labs (owner).

## M13 (owner 11 Dec 2026, after M12 release)
lane lx: GH-90 (lane-builder; skills frontend). Owns src/labs/**, src/practice/lab/**, app/labs/**, src/scenario/** run step files, content/ddia-1e/ch0{1,2}/scenarios/** lab fields only.
lane q: GH-91 (lane-builder-standard; skills frontend). Owns new files src/labs/queue*, src/practice/lab/QueueLab*, useQueueRun.ts only.
lane c1: Neon diagram critique ch1 then ch2 then ch3 (lane-builder; skills frontend motion). Owns content/ddia-1e/ch0{1,2,3}/** except scenarios/, src/scene/** kit and models (not ChapterLesson.tsx's PracticeChip: Lead).
lane dr: GH-92 (lane-builder; skills frontend motion). Owns src/labs/design/**, src/practice/lab/DesignRun*, and one-button wiring in src/practice/workspace run bar + src/scenario/RunDrawer.tsx (lx is on ch3 content now).

## M14 (owner yes 11 Dec 2026: "go ahead with whatever you think"), issues/M14/
Released to main c62488a; production push rate-limited by Vercel (24 h). Chapters paused after ch1-3 (owner).
lane sl: GH-93 (lane-builder; skills frontend). Owns src/contracts/scenario.ts (slice fields), content/slices/**, src/content loaders for slices, app/practice/slices/** (new), src/progress/types.ts itemKind 'slice'.
lane tl: GH-96 (lane-builder). Owns src/sim/** (schedule + series; hidden sim gate by the Lead), src/contracts/sim.ts, src/scenario/runs/timeline view (new files).
lane cd: GH-95 (lane-builder-standard; skills frontend). Owns app/practice/page.tsx, src/practice/{Catalogue,roadmap,filter,progress,data}* and new src/practice/cards/**.
GH-97 after GH-93 + GH-94.

M14 landed on main cf6477c (11 Dec 2026 14:15): slices video-streaming/play-position, ticketing/event-page, ride-hailing (stadium), What about B? with honest sweeps, problem and slice cards, sim timeline + queue_lag_below, drawing reader (GH-94). Neon slices review fixed (top 8). Production push blocked by the Vercel daily deployment limit; push main:production once it clears.

GH-98 (11 Dec 2026): corpus 28 real drawings (10 held out). After general reader fixes: visible 16/18 same verdict+bottleneck, held-out 7/10; tier 1 28/28; cards right 96%. Reports .tsf/review/drawing-acceptance.md and .tsf/review/heldout/*.md. Queue utilisation fixed in both engines (7a6c3f9, c103316). Not released yet: cards + queue fix + reader rules need the owner's yes.

GH-99 released 11 Dec 17:54 with GH-100 (URL shortener, rate limiter, notifications). GH-101 (sharding write-wall, metrics flush-burst, search autocomplete) on main 16929b6 with ladder order; awaiting the owner's release yes. All lanes closed.

## M15 batch 3 (GH-102)
lane sv: GH-102 part A (done, landed 5e70326)
lane g2: GH-102 part B (done, landed 2a00d10); released a0731f6; direction under discussion (.tsf/research/direction-shortlist.md)
Lead adds SLICE_LADDER entries in src/content/slices.ts at landing.

## M16 "Call it, then run it" pilot (issues/M16): released 6d904e8 on 11 Dec; all lanes closed. Known: 1100px with both panels makes the board ~250px; at 390, badges overlap small boxes; a saved board via the phone Board tab is not fitted
lane k: GH-103 GH-104 (owns src/practice/calls/**, the call UI on app/practice/slices/[product]/[slice]/** and src/slices/sweep.ts additions; the optional `shift` field in src/contracts/scenario.ts). Seat: Opus (scoring logic)
lane t: GH-105 GH-106 (owns src/review/**, content/slices/url-shortener/**/hidden.json, the new twin slice dir and its variants line, the optional `bars` and `disguise` fields in src/contracts/scenario.ts after lane k's field, by contract). Seat: Sonnet
lane h: GH-107 (owns app/page.tsx, src/home/**, src/tour/**). Seat: Sonnet; skills h: frontend
review: GH-104 GH-105
Contract file src/contracts/scenario.ts: one optional field per lane, written by the Lead as a scaffold before the lanes start.
lane g: GH-108 (done, released ddc1175 on 12 Dec 2026) (owned src/tour/**, src/home/**, app/page.tsx, guided additions in src/slices/BuildMode.tsx and app/practice/slices/**). Seat: Opus

## M17 Call it on every problem (issues/M17), owner "roll it out to the other problems" 12 Dec 2026
lane a: GH-109
lane b: GH-110
lane c: GH-113 (lands alone first) GH-111 GH-112 (GH-112 to whichever lane frees first)
review: GH-113
skills a: none
skills b: none
skills c: none
Seats: Opus (lane-builder) for all three; the shift tuning is subtle sim logic (see the GH-104 review).
Files:
- lane a: content/slices/{rate-limiter,notifications,consistent-hashing,unique-id-generator}/**, src/practice/calls/shifts.a.test.ts
- lane b: content/slices/{metrics-monitoring,search-autocomplete,ai-assistant,player-profiles}/**, src/practice/calls/shifts.b.test.ts
- lane b (from 12 Dec, loophole fix): src/practice/calls/fix.ts and fix.test.ts, the optional addedHitRate field in src/contracts/scenario.ts
- lane c: content/slices/{ticketing,video-streaming,ride-hailing}/**, src/practice/calls/shifts.c.test.ts, src/review/settle.ts, src/review/settle.test.ts, and for GH-113 src/slices/sweep.ts, src/practice/calls/{fix,CallIt}.ts* and their tests, the Call it wiring in src/slices/BuildMode.tsx, and the shift in content/slices/url-shortener/redirect-storm/scenario.json (GH-113 option A), and the size-2 app line in src/scenario/variants/classics.ts:45, and scaleOp in src/slices/patch.ts
- Nobody: src/sim/**, src/contracts/**, src/practice/calls/ledger.ts (report blocked instead)
Contract: ScenarioPublic.shift and rubric bars in src/contracts/scenario.ts (M16). markFix/shiftCases in src/practice/calls/fix.ts:83-107; sweep in src/slices/sweep.ts; loadScenario(id) src/content/index.ts:23 takes "slice.<p>.<s>.<level>@<variant>".
structure: content edits are JSON only; each lane's tests live in its own shifts.<l>.test.ts.
prose: UK spelling, plain words, each bar standalone; no book or outside rubric text.

## M18 interview-level designs and show the workings (issues/M18), owner yes to all three 12 Dec 2026
lane w: GH-114 (done) GH-118 harness (done, full run waits for idle builders); sim async-loss (landed c1b2010), queue-down fix, then GH-116 f2 share: rate-limiter, notifications, unique-id-generator, metrics-monitoring
lane b: GH-115 (repaired, landed 989c153; re-review running) GH-117 part 1 (resumed) then GH-116: player-profiles, video-streaming, consistent-hashing
lane c: GH-119 (done, landed 69ec57c) GH-117 part 2: board at 1100 px and 390 px (worktree .tsf/lanes/c)
lane c: board fixes and GH-120 (landed 6fd5759), toolbar fix, then GH-116 f3 share: search-autocomplete, ai-assistant, ticketing, ride-hailing
review: GH-114 GH-115
skills w: frontend
skills f: none
skills t: frontend
Seats: Opus for w and f; Sonnet for t.
Files:
- lane w: src/sim/** for the async-loss rule (hidden gate), src/sim/des/** (trace), the details panel and run view in src/scenario/BoardScreen.tsx and src/practice/workspace/ResultsDrawer.tsx, new src/workings/**, app/accuracy/**, later scripts/calibrate/** and docs/accuracy.*
- lane f: content/slices/url-shortener/**, the URL entries in src/scenario/variants/classics.ts, src/practice/cards/art/drawings*.tsx for its problems, src/practice/calls/fix.test.ts
- lane b (M18) also: src/practice/calls/{fix,CallIt}.test.ts* pilot expectations; for GH-117 src/tour/**, src/home/**, guided parts of src/slices/BuildMode.tsx, Whiteboard fitting
- lane c (M18, GH-117 part 2): board layout in src/scenario/BoardScreen.tsx and Whiteboard fitting, badge placement; lane b keeps src/tour/**
- lane c (M18): src/scenario/board.ts, the hit-rate resolve step, its own optional field in src/contracts/scenario.ts
- Contract: ScenarioPublic.reviewOnly (scaffold, src/contracts/scenario.ts)
Research: .tsf/research/full-designs.md (depth spec for all 12, in progress)

M18 status 12 Dec evening: GH-116 landed for b (ec57090) and c (e676980), reviews in .tsf/review/GH-116-b.md and GH-116-c.md, repair round 1 running.
- w: lag-clock fix, then the queue-must-feed-a-worker rule (src/sim/noroute.ts), then the steady-model queue fix, then GH-116 for rate-limiter and notifications (unique-id-generator and metrics-monitoring moved to b).
- b: repairs to video, player-profiles, message store.
- c: ride-hailing variant fix, then search, assistant and ticketing repairs.

M18 status 13 Dec 00:20: all 12 full designs on main (407f305), with reviews in .tsf/review/GH-116-*.md, all repaired. Sim rules landed: async loss, queue retry, Failure.op/notOp/fromQueue, lag scaling, queue feeds worker, read served only by a waited-for box, DB concurrency priced, per-client limits, op-scoped lag, refusal cost.
Next: GH-118 full Docker run (w, alone), then catalogue decisions (Kafka partition rate, Cassandra per node), retunes if needed, finish.sh, owner release ask.
Rule since 12 Dec 21:00: one heavy job at a time; builders run targeted tests only until the Lead says "go ready".
Ownership 13 Dec 01:50: sweep.ts and CallIt.tsx moved from lane c to lane b (Call it blame fix). w: partition cap in src/sim model/des/analytical. c: catalogue Kafka plus content resize.

## M19 (owner 13 Dec): easier tour, explaining panels
lane b: GH-121 (src/tour/**, src/slices/BuildMode.tsx, palette/layout UI, src/scenario/Inspector.tsx tour mode and arrow fields)
lane c: GH-122 (new src/scenario/explain/** for the box and arrow sections, src/practice/lab/DesignRun.tsx, run bar "How the run works")
Inspector.tsx is b's. c adds its sections as components in src/scenario/explain/; b mounts them in Inspector (one line each). Contract: `<BoxRunNotes node={...} />` and `<ArrowRunNotes edge={...} />`.
GH-123 (owner 13 Dec, overlap and polish): lane w = the placement engine (new src/scenario/placement.ts, plus chips.ts, badges.ts and arrowLabels.ts, and the zero-overlap test over all references). Lane b = the cards, fit, tour card, panel chrome, the impeccable polish and React Bits motion (src/tour/**, BoardScreen.tsx, fitBoxes.ts, Whiteboard*.tsx). Contract: placement.ts exports `place(items: Placeable[], obstacles: Rect[], view: Rect): Placed[]`. b calls it, and w writes it.

Released 13 Dec 2026: production = 1de2193 (owner yes). M17, M18 and M19 (GH-121 to GH-124 plus the replay rebuild) are live. Schema unchanged; no new running costs.
