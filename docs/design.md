# Design: system design practice from my own books

Status: draft for confirmation, 9 December 2026. Decisions are recorded in `docs/adr/`, running costs in `docs/costs.md`, and the research behind them in `docs/research/reports/`.

## What it is

A LeetCode-style practice site for system design, built from books I own. DDIA (1st edition, 2017) comes first, then Chip Huyen's AI Engineering. Each chapter has an explainer with interactive diagrams, followed by two scenarios: one classic and one AI-native. In each scenario you clarify requirements, estimate load, draw a design on a whiteboard, run it in a simulator, explain your reasoning, compare your design with reference solutions, and defend it to an AI reviewer.

In the December 2026 research, no product combined chapter-grounded scenarios, a design you can run against numbers, reference solutions run side by side with yours, and a review you have to defend. LLM Architect, by its own description, simulates AI components, but it has no book grounding and no defence step. Nobody has tried it yet. The interview tools that were checked grade talk and diagrams, but none of them runs the design.

## User story

"I've just read DDIA chapter 1. I want a 20-minute scenario that makes me apply it. I want numbers that show whether my design holds up, reference solutions to compare against, and a reviewer that makes me defend my choices, so that I still remember it a week later."

## Who can do what

| Who | Can do |
|---|---|
| Anyone with the link | Browse the book, chapters, explainers and scenarios; use the whiteboard, the simulator, the estimate checks and the reference solutions; watch a replay of one of my real sessions. None of this makes a model call. |
| Signed in with GitHub | All of the above, plus AI review and grading: 3 sessions per person per day, inside a global daily cap. |
| Me (owner) | Everything, plus "Ask the book", which answers from the book's actual passages with page citations. |

## Scenario flow

1. **Brief.** The scenario and its time limit.
2. **Clarify.** You ask questions in your own words. A cheap model answers only from the scenario's hidden fact sheet. You earn points for asking about the facts that matter.
3. **Estimate.** Requests per second, storage and bandwidth. Code checks each figure against a tolerance band.
4. **Draw.** An Excalidraw whiteboard with a palette of typed components. Only typed shapes, and the arrows snapped to them, are run; free doodles are allowed.
5. **Run.** Correctness invariants are hard pass/fail gates. Each metric (cost, p99, throughput) appears as a histogram, with your design marked against the reference solutions.
6. **Reason.** Short notes on key decisions, typed or dictated.
7. **Reveal.** The reference solutions, from worst to best, each run side by side with yours, with an explanation of why it wins.
8. **Review and grade.** A Claude Haiku reviewer agent questions your trade-offs. A Gemini grader scores your reasoning against the rubric.

Attempt first: the reviewer gives no answers until you submit.

## Grading

Code grades whatever code can: estimates against tolerance bands, the simulator's invariants, and which facts you asked about. The AI grades only judgement, using binary rubric checks that each come with a written critique. Generation and grading use different model families. See ADR 0005.

## Simulator

Our own engine, written in TypeScript, runs in a Web Worker. It has three layers:

- **Analytical:** formulas such as Little's law, utilisation and the bottleneck law, for instant feedback while you edit.
- **Discrete-event simulation:** seeded and repeatable. It runs when you press Run, and gives percentiles, fan-out and bursts.
- **Monte Carlo:** samples over each parameter's range to produce result bands, for example "B beats A in 92% of runs".

Each component (Postgres, Cassandra, Redis, Kafka, an LLM call and so on) and each protocol (HTTP/1.1 with JSON, gRPC) is a profile in a catalogue, with ranges taken from cited sources. Changing the database type swaps a profile, without new code. A correctness mode replays races, such as two buyers taking the last ticket under read committed, for the chapters on transactions, replication and consensus.

On accuracy, the claim we make is that rankings are reliable and absolute numbers are within roughly ±20 to 50%. See ADR 0004.

## Reviewer agent

The reviewer is Claude Haiku 5.5 with tools:

- `read_canvas`: the design as a graph
- `run_simulation`: runs a variant, for example 10x traffic
- `get_fact`: answers from the hidden fact sheet
- `lookup_concept`: chapter concepts with page references
- `past_mistakes`: added later
- `search_book`: the owner only

Agent evals check which tool it chose and the arguments it passed. The same tools will later be exposed as an MCP server.

## RAG

The full text of each book is indexed in Neon for "Ask the book". Only the owner can query it; the public never sees a book passage. Each chunk is split on the book's own sections and keeps its page number. Each chunk also gets a short context sentence. Keyword search and vector search are merged by rank fusion, the top results are re-ranked, and answers cite pages.

The same index is used three ways:

- "Ask the book" while reading
- an MCP server for Claude Desktop and Claude Code
- a CI check that every page reference in the public content is correct

A step is kept only if it improves recall@k on a set of 40 to 60 questions whose answer pages are known. The public reviewer keeps the chapter's own notes in its prompt, because they fit. The proposal is to build the pipeline ourselves on Neon and measure it against Gemini File Search as a managed baseline (ADR 0006). Vertex AI RAG Engine is ruled out because it costs about $90 a month even when idle.

## Evals

`evals/REPORT.md` is the main portfolio artefact. It will contain:

- a failure taxonomy drawn from real traces
- the grader's true-positive and true-negative rates, plus Cohen's kappa with confidence intervals, measured on 50 to 100 of my own hand-labelled answers
- retrieval ablations
- the promptfoo CI run that caught a deliberately broken prompt
- the cost of each eval run

## Content pipeline and copyright

For each chapter, Claude Code reads that chapter from the local PDF and writes original content into `content/ddia-1e/chNN/`:

- the explainer and its interactive diagrams
- two scenarios, each with a fact sheet
- the reference solutions
- the rubric
- key terms with chapter-and-section references (ADR 0008 amendment)

I review each chapter before it goes live. Public content uses the book's terms word for word, but never its paragraphs. PDFs stay in `books/`, which git ignores. See ADR 0008.

## Budget

The worst case is £30 a month. On top of that:

- a global cap of £1 a day
- 3 AI sessions per person per day
- a ledger that reserves the estimated cost before each call and settles the exact cost afterwards
- email alerts at 50%, 80% and 100%

All limits live in one config file. See ADR 0007 and `docs/costs.md`.

## Plan

1. Chapter 1, end to end and polished. It becomes the template.
2. The other DDIA chapters, one at a time, each going live when it's finished. Each chapter adds the simulator parts it needs.
3. Ask the book and the MCP server, then evals/REPORT.md.
4. AI Engineering. Its PDF has a text layer (about 170K words), so it doesn't need OCR.
5. After the whole book: narrate-to-draw voice, past-mistakes retrieval, spaced retests, and public rankings, where the server re-runs top results to stop forged client scores.

## Chapter 1 slice

**In:**
- A book page listing all 12 chapters, with 2 to 12 marked "coming".
- The chapter 1 explainer, with three interactive diagrams: load parameters, percentiles and tail latency, and fan-out on write versus on read.
- Two scenarios: a home timeline for 50M users, and a p99 latency budget for an assistant that chains three model calls.
- The whole flow: clarify, estimate, draw, run, reason, reveal, review and grade.
- A whiteboard palette with client, load balancer, app server, cache, database, queue and LLM call.
- The simulator's analytical layer, seeded discrete-event simulation and Monte Carlo bands.
- Three reference solutions per scenario.
- A reviewer with `read_canvas`, `run_simulation` and `get_fact`, plus the Gemini grade.

**Waits:**
- correctness mode, which arrives with chapters 5, 7 and 9
- Ask the book, RAG and the MCP server
- evals/REPORT.md, which needs real labelled sessions
- dictation
- the replay demo, which needs a real session to replay
- spaced retests

**AI access in the first deploy:** owner only, behind sign-in, with the provider spend limits as the guard. Public AI opens once the ledger, caps and alerts are in.

**Honest estimate:** 5 to 8 focused days. The simulator engine and the whiteboard-to-graph conversion take most of that, and both are reused by every later chapter.

## Deferred from the original brief

| Item | When | Why |
|---|---|---|
| Recall questions with first-try stars | With retests, after chapter 1 | The scenario flow comes first |
| Design record (published diagram, decisions, results, transcript) | With the replay demo | Built on the same stored session |
| Red-team mode (find planted faults) | After the DDIA chapters | Still the one gap nobody else covers. Its planted faults give the grader an answer key |
| Hint cost | With the reviewer, if hints are added | The evidence on hint penalties is mixed. Retest scores carry the weight instead |
| Grading the delayed retest | With spaced retests | The research says in-session scores mislead. This is where learning is measured |
| Seeded scenario variants (same brief, new numbers; bands and reference runs recomputed by code) | With spaced retests | A retest on the identical scenario tests memory of the answer. Model-written scenarios stay an authoring aid the owner reviews, never generated live |
| Hidden scenario files (fact sheets, bands, rubrics) out of the public repo | With public rankings | Until then, reading them on GitHub only spoils your own practice |

## Stack

| Area | Repo | Stars | Licence |
|---|---|---|---|
| App | vercel/next.js | 144k | MIT |
| Whiteboard | excalidraw/excalidraw | 137k | MIT |
| Text to diagram | excalidraw/mermaid-to-excalidraw | 0.9k | MIT |
| UI | shadcn-ui/ui | 130k | MIT |
| Explainer diagrams | xyflow/xyflow | 39k | MIT |
| Animation | motiondivision/motion | 36k | MIT |
| Charts | d3/d3 | 114k | ISC |
| Model calls | vercel/ai | 28k | Apache-2.0 |
| Evals | promptfoo/promptfoo | 28k | MIT |
| Tracing | langfuse/langfuse | 38k | MIT core |
| Sign-in | better-auth/better-auth | 31k | MIT |
| Database | drizzle-team/drizzle-orm | 37k | Apache-2.0 |
| Retests | open-spaced-repetition/ts-fsrs | 0.9k | MIT |
| Simulator ideas | workersio/breakscale | 2.6k | MIT, ideas only |

## Repo layout (proposed)

```
app/            Next.js routes
src/sim/        simulator engine (pure TypeScript, no React)
src/whiteboard/ Excalidraw palette and canvas-to-graph conversion
src/review/     reviewer agent, tools, grader
src/rag/        retrieval
src/budget/     ledger, caps, alerts
content/        per-book, per-chapter content (original writing)
evals/          eval sets, promptfoo config, REPORT.md
tools/ingest/   scripts that read books/ on my laptop
docs/           design, ADRs, costs, research
books/          PDFs, git-ignored
```

## Still to verify

- That Excalidraw's `customData` survives a save and reload. This is the first spike.
- The minimum cacheable prompt length for Haiku 5.5.
- Neon's cold-start latency.
- That Gemini File Search, the managed RAG baseline, really behaves as documented. Its docs mention no hybrid search or reranking.
