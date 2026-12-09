# Open-source building blocks for a system design practice web app (as of 9 Dec 2026)

Method: stars, licence (SPDX as GitHub reports it, then LICENSE text where SPDX was NOASSERTION), and last-push dates pulled with `gh api repos/OWNER/REPO` on 9 Dec 2026. "Pushed" = last push to default branch. Stars are approximate snapshots. Items marked UNVERIFIED rest on a single secondary source or weren't checked.

## 1. Whiteboard: Excalidraw ecosystem

### Takeaway
Use `@excalidraw/excalidraw` (MIT, 137k stars, pushed same day) embedded client-side in Next.js, plus `@excalidraw/mermaid-to-excalidraw` for text-to-diagram, with a hand-built component library. Excalidraw's own official library site has AWS icon sets, but no strong "system design stencils" pack exists; plan to curate your own (generic LB, cache, DB, queue, CDN shapes). Gotchas: latest tagged release v0.18.1 is Apr 2026 and mermaid-to-excalidraw's last release is Jul 2024 (commits continue to Nov 2026), and Excalidraw needs a sized parent and client-only rendering in Next.js.

### Cited Findings
Ranked shortlist:
1. **excalidraw/excalidraw** — https://github.com/excalidraw/excalidraw — 137,163 stars, MIT, pushed 2026-12-09, latest release v0.18.1 (2026-04-21). React component; fit: the whiteboard itself. Gotcha: "Excalidraw fills its parent, so the parent needs a height"; Next.js setup guidance is in the docs. Unreleased fixes via `@excalidraw/excalidraw@next`. — [GitHub](https://github.com/excalidraw/excalidraw), [releases](https://github.com/excalidraw/excalidraw/releases)
2. **excalidraw/mermaid-to-excalidraw** — https://github.com/excalidraw/mermaid-to-excalidraw — 924 stars, MIT, last commit 2026-11-09, last release v1.1.0 (2024-07-10). Fit: convert Mermaid text (e.g., LLM-generated) into Excalidraw elements for AI-to-diagram or "reference solution" rendering. Gotcha: stale tagged releases; only flowchart-type diagrams convert to native elements, others come out as images (from my knowledge of the README, not re-verified this session). — [GitHub](https://github.com/excalidraw/mermaid-to-excalidraw)
3. **excalidraw/excalidraw-libraries** — https://github.com/excalidraw/excalidraw-libraries — 1,276 stars, MIT, pushed 2026-12-08. Fit: official community library registry (libraries.excalidraw.com) including AWS Architecture Icons, AWS Serverless and AWS Simple Icons entries. Gotcha: older AWS libraries date from 2021–2022 PRs and may be stale; AWS icon use is subject to AWS terms. — [repo](https://github.com/excalidraw/excalidraw-libraries), [AWS PR](https://github.com/excalidraw/excalidraw-libraries/pull/462), [libraries site snapshot](https://libraries.excalidraw.com/?theme=light&sort=default)
4. **excalidraw/excalidraw-mcp** — https://github.com/excalidraw/excalidraw-mcp — 5,745 stars, no licence file detected by GitHub (SPDX "none"), pushed 2026-03-24; "Fast and streamable Excalidraw MCP App". Fit: reference for how an LLM streams Excalidraw elements; Gotcha: no declared licence means don't copy code. — [GitHub](https://github.com/excalidraw/excalidraw-mcp)
5. **excalidraw/excalidraw-room** — https://github.com/excalidraw/excalidraw-room — 544 stars, MIT, last push 2024-07-12. Fit: socket.io collaboration server. Gotcha: dormant; and collaboration is out of scope for a solo practice app. — [GitHub](https://github.com/excalidraw/excalidraw-room)
6. **runax-software/runax-excalidraw-icons** — https://github.com/runax-software/runax-excalidraw-icons — 0 stars, licence NOASSERTION, pushed 2026-12-06; claims AWS (810 icons), Azure, Kubernetes, Cloudflare, networking, data, observability packs. Gotcha: brand-new, zero adoption, vendor icons carry AWS/Microsoft terms; Excalidraw drops a library's images on import so the project ships a separate "native" library. — [GitHub](https://github.com/runax-software/runax-excalidraw-icons), [search summary](https://github.com/runax-software/runax-excalidraw-icons)

Not recommended: **tldraw** (https://github.com/tldraw/tldraw, 51,791 stars, pushed 2026-12-09) — custom "tldraw license" (not OSI; production use requires a licence/watermark terms), so conflicts with MIT/Apache preference. — [LICENSE](https://github.com/tldraw/tldraw/blob/main/LICENSE.md)

AI-to-Excalidraw projects: GitHub star-sorted searches for "excalidraw ai diagram" returned only tiny projects (largest 82 stars, AGPL-3.0: Itz-Agasta/OpenDiagram; 48 stars AGPL: zsviczian/obsidian-excalidraw-cli). — [search](https://github.com/Itz-Agasta/OpenDiagram)

### Inferences
- Recommended pick: Excalidraw + mermaid-to-excalidraw (or ask Claude/Gemini to emit Excalidraw element JSON directly, as excalidraw-mcp does) for reference answers. Build one in-house system-design stencil library (small, ~15 shapes) rather than depend on the new runax pack.
- Avoid AGPL AI-to-Excalidraw repos.
- Collaboration add-ons are unnecessary; persist scene JSON (`elements`, `appState`) in Neon.

### Gaps
- Did not confirm mermaid-to-excalidraw's supported diagram types this session.
- No authoritative list of system-design-specific Excalidraw libraries found; star counts for libraries.excalidraw.com entries not available (site not machine-readable).

## 2. System design content and simulators

### Takeaway
Most-starred content repos are NOT permissively reusable: the System Design Primer is CC BY 4.0 (usable with attribution), but ByteByteGo's system-design-101 and karanpratapsingh/system-design are CC BY-NC-ND 4.0 (no commercial use, no derivatives) and awesome-system-design-resources is GPL-3.0. For simulators, **Breakscale** (MIT, 2.6k stars, active) is the clear leader and a direct reference/fork candidate for the Web Worker simulator.

### Cited Findings
Content repos:
1. **donnemartin/system-design-primer** — https://github.com/donnemartin/system-design-primer — 379,851 stars, pushed 2026-09-15. Licence file: Creative Commons Attribution 4.0 (CC BY 4.0) (GitHub reports "Other"). Reusable with attribution, including diagrams. — [LICENSE.txt](https://github.com/donnemartin/system-design-primer/blob/master/LICENSE.txt)
2. **karanpratapsingh/system-design** — 47,319 stars, pushed 2026-12-06, CC BY-NC-ND 4.0 per LICENSE text. Not reusable commercially. — [GitHub](https://github.com/karanpratapsingh/system-design)
3. **ByteByteGoHq/system-design-101** — 91,652 stars, last push 2025-04-04 (stale ~8 months), README says CC BY-NC-ND 4.0. Do not reuse diagrams. — [GitHub](https://github.com/ByteByteGoHq/system-design-101)
4. **madd86/awesome-system-design** — 12,683 stars, CC0-1.0, pushed 2026-11-24. Link list; fully reusable as a reading-list source. — [GitHub](https://github.com/madd86/awesome-system-design)
5. **ashishps1/awesome-system-design-resources** — 43,846 stars, GPL-3.0, pushed 2026-12-05. Copyleft; link to, don't copy. — [GitHub](https://github.com/ashishps1/awesome-system-design-resources)

Simulators:
1. **workersio/breakscale** — https://github.com/workersio/breakscale — 2,626 stars, MIT, pushed 2026-12-09, no GitHub "latest release" (404). Real discrete-event simulation in browser with LBs, caches, DBs, queues and "29 other components"; latency percentiles, queues filling, circuit breakers, retry storms; also VS Code extension and MCP server (`breakscale-mcp` on npm); has docs site. Fit: best reference/fork for simulator engine and component model; TypeScript. — [README](https://github.com/workersio/breakscale)
2. **Derssa/Torollo** — 448 stars, MIT, pushed 2026-09-24; "Backend Systems Lab". Not inspected in detail. — [GitHub](https://github.com/Derssa/Torollo)
3. **vijaygupta18/system-design-simulator** — 431 stars, MIT, pushed 2026-09-03; Next.js "interview simulator" with load simulation and scoring; many forks exist. Closest to the product idea (practice + scoring). — [GitHub](https://github.com/vijaygupta18/system-design-simulator)
4. **minchenlee/loadsketch** — 133 stars, MIT, pushed 2026-12-09; "sketch a system, send traffic, see what breaks first". — [GitHub](https://github.com/minchenlee/loadsketch)
5. **paperTigerToo/systemDesignVisual** — 0 stars, no licence; seeded discrete-event engine checked against textbook queueing formulas (reportedly). Seeded-determinism idea worth copying conceptually, not code. — [GitHub](https://github.com/paperTigerToo/systemDesignVisual)
6. Others in search results (NuthanReddy fork "adapted from Breakscale", javanhut/SystemDesignSim in Go, P1gBagPt/system-designs) are tiny. "paperdraw", "crucible", "system-designer-rs" were not found as GitHub repos by `gh api` guesses or web search (paperdraw/breakscale owners guessed wrongly; paperdraw returned no results). — [web search result](https://github.com/NuthanReddy/system-design-simulator)

### Inferences
- Recommended: read Breakscale's engine first; fork selectively (MIT lets you copy with notice). Write your own question content; link to Primer (CC BY) with attribution if you quote it.
- Avoid any ByteByteGo or karanpratapsingh diagrams/text in a commercial or derivative product.
- Breakscale being "measured" per request in browser validates the Web Worker design.

### Gaps
- Did not read Breakscale source (worker usage, determinism, file layout, bundle size); Torollo not inspected.
- paperdraw, crucible, system-designer-rs: not found; may exist under other names/owners.
- Licence of any of the content repos' individual images not audited.

## 3. Interactive explainers / animated diagrams

### Takeaway
For step-through animated architecture diagrams, use **React Flow (@xyflow/react)** for node/edge layout with custom animated edges, plus **Motion** (MIT) for transitions. Avoid Remotion (company licence, paid above small teams) and Idyll (dormant since 2023).

### Cited Findings
1. **xyflow/xyflow (React Flow)** — https://github.com/xyflow/xyflow — 39,331 stars, MIT, pushed 2026-12-09. Fit: node-based diagram UI with animated edges; good for read-only explainer diagrams distinct from the Excalidraw canvas. — [GitHub](https://github.com/xyflow/xyflow)
2. **motiondivision/motion (Motion, ex-Framer Motion)** — https://github.com/motiondivision/motion — 36,240 stars, MIT, pushed 2026-12-08. Fit: React animations, layout transitions, sequencing. — [GitHub](https://github.com/motiondivision/motion)
3. **pmndrs/react-spring** — 29,381 stars, MIT, pushed 2026-12-09. Alternative physics animation. — [GitHub](https://github.com/pmndrs/react-spring)
4. **d3/d3** — 114,121 stars, ISC, pushed 2026-11-23. Low-level; use for charts of simulator output rather than architecture diagrams. — [GitHub](https://github.com/d3/d3)
5. **mermaid-js/mermaid** — 91,395 stars, MIT, pushed 2026-12-09. Static text diagrams; no step-through. — [GitHub](https://github.com/mermaid-js/mermaid)
6. **remotion-dev/remotion** — 78,621 stars, custom Remotion License (GitHub: Other) — not MIT/Apache; licence text notes a change coming in Remotion 5.0. Video rendering, not interactive. — [LICENSE](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md)
7. **idyll-lang/idyll** — 2,045 stars, MIT, last push 2023-02-04 (dormant). — [GitHub](https://github.com/idyll-lang/idyll)
8. **theatre-js/theatre** — 13,285 stars, Apache-2.0, last push 2024-08-14 (quiet). Timeline animation editor. — [GitHub](https://github.com/theatre-js/theatre)

### Inferences
- Recommended: React Flow + Motion, with step state as a plain array of frames (request path highlights). Breakscale's own visualisation is an additional reference.

### Gaps
- Did not survey open-source interactive explainer sites (e.g., explorable explanation sites); no evidence gathered this session.

## 4. LLM app infrastructure

### Takeaway
Use Vercel AI SDK (Apache-2.0) for model calls and `generateObject`-style structured output with Zod; add **Langfuse** (MIT core, hosted free tier) or **Helicone** (Apache-2.0) for tracing and cost; use **promptfoo** (MIT) for offline rubric/regression evals. Skip LiteLLM unless you want a self-hosted proxy (adds a server, which Vercel serverless doesn't suit).

### Cited Findings
1. **vercel/ai** — https://github.com/vercel/ai — 28,466 stars, Apache-2.0 (LICENSE text, "Copyright 2023 Vercel, Inc."), pushed 2026-12-09 with frequent package releases. — [LICENSE](https://github.com/vercel/ai/blob/main/LICENSE)
2. **promptfoo/promptfoo** — 28,187 stars, MIT, pushed 2026-12-09, release 0.127.0 (2026-12-02). CLI/CI prompt and rubric evals. — [GitHub](https://github.com/promptfoo/promptfoo)
3. **langfuse/langfuse** — 38,413 stars, "MIT Expat" except `ee/` directories under a separate licence; Copyright ClickHouse, Inc. (2023–2026); pushed 2026-12-09, v4.95.0 (2026-12-08). Tracing, cost, evals, prompt mgmt. Gotcha: some features enterprise-licensed; self-hosting needs ClickHouse/Postgres/Redis, so prefer hosted cloud. — [LICENSE](https://github.com/langfuse/langfuse/blob/main/LICENSE)
4. **Helicone/helicone** — 6,313 stars, Apache-2.0, pushed 2026-12-09. Proxy/gateway style observability; webhooks docs exist. — [GitHub](https://github.com/Helicone/helicone)
5. **traceloop/openllmetry** — 7,569 stars, Apache-2.0, pushed 2026-12-09. OpenTelemetry-based; Python-first (JS SDK exists). — [GitHub](https://github.com/traceloop/openllmetry)
6. **BerriAI/litellm** — 64,827 stars, MIT for most content but `litellm/enterprise/` is under a separate licence (GitHub "Other"), pushed 2026-12-09. Budgets and alerts: max_budget alerts by Slack, webhook or email; email defaults to 80% threshold, goes only to the key owner's email; webhook events `budget_crossed` and `soft_budget_crossed` (labelled beta); `soft_budget` alerts only for teams and projects per docs. Open issue requests configurable-threshold webhooks. — [budgets docs](https://docs.litellm.ai/docs/proxy/budgets), [alerting docs](https://docs.litellm.ai/docs/proxy/alerting), [issue #32597](https://github.com/BerriAI/litellm/issues/32597)
7. **confident-ai/deepeval** — 20,157 stars, Apache-2.0, pushed 2026-12-04. Python, pytest-style LLM evals. — [GitHub](https://github.com/confident-ai/deepeval)
8. **openai/evals** — 19,860 stars, MIT text, last push 2026-04-14 (slow). — [GitHub](https://github.com/openai/evals)
9. **UKGovernmentBEIS/inspect_ai** — 3,486 stars, MIT, pushed 2026-12-09. Python eval framework. — [GitHub](https://github.com/UKGovernmentBEIS/inspect_ai)
10. **Portkey-AI/gateway** — 13,496 stars, MIT, pushed 2026-11-20. Gateway with budget limits (feature not verified here). — [GitHub](https://github.com/Portkey-AI/gateway)
11. **vercel/ai-elements** — 2,546 stars, GitHub shows NOASSERTION (not checked), pushed 2026-12-07; chat UI components. — [GitHub](https://github.com/vercel/ai-elements)

### Inferences
- Recommended: AI SDK + Zod schemas for reviewer/grader JSON, Langfuse Cloud (or Helicone) for tracing, promptfoo for CI evals of the grader (golden answers). For the hard budget cap, build a small in-app counter in Postgres (tokens x price per call, daily/user/global) — none of the observability tools is a substitute for an enforced pre-call check in a serverless app.
- Python-only eval frameworks (DeepEval, Inspect) don't fit a TypeScript repo without a sidecar.

### Gaps
- Did not verify Helicone's webhook/alert specifics (page fetched but JS-rendered), Langfuse alerting, Langfuse free-tier limits, or AI SDK structured-output API names (AI SDK APIs change; check `node_modules/ai/docs` at build time).
- Helicone's maintenance status (README had no clear signal) not confirmed.

## 5. Auth, rate limiting, budget

### Takeaway
Pick **Better Auth** (MIT, 31k stars, pushed daily) with GitHub provider and Drizzle/Postgres on Neon; Auth.js is now maintained by the Better Auth team and new projects are told to start with Better Auth. Use **@upstash/ratelimit** (MIT) for per-user limits; implement spend caps in your own DB.

### Cited Findings
1. **better-auth/better-auth** — https://github.com/better-auth/better-auth — 31,041 stars, MIT, pushed 2026-12-09, v1.7.30 (2026-12-07). — [GitHub](https://github.com/better-auth/better-auth)
2. **nextauthjs/next-auth (Auth.js)** — 28,392 stars, ISC, pushed 2026-07-22. README: "Auth js is now part of Better Auth... We recommend new projects to start with Better Auth unless there are some very specific feature gaps (most notably stateless session management without a database)." Handover dated 22 Sep 2025. — [announcement](https://better-auth.com/blog/authjs-joins-better-auth), [discussion](https://github.com/nextauthjs/next-auth/discussions/13252)
3. Neon offers "Managed Better Auth" (Neon Auth stores users in your database and branches with it). — [Neon pricing page](https://neon.com/pricing)
4. **upstash/ratelimit-js** — 2,052 stars, MIT, v2.2.4 (2026-11-30). Serverless-friendly sliding-window limits on Upstash Redis (free tier exists; limits not verified). — [GitHub](https://github.com/upstash/ratelimit-js)
5. **Clerk** (clerk/javascript SDK 1,791 stars, MIT, pushed 2026-12-09) — hosted service; SDK is MIT but auth backend is proprietary. Free tier details not verified. — [GitHub](https://github.com/clerk/javascript)
6. Budget alert capable tools: LiteLLM (Slack/webhook/email, see section 4); Langfuse and Helicone not verified.
7. One search result claimed Vercel acquired Better Auth in July 2026; only a single source and not verified. — [search result summary](https://blog.logrocket.com/best-auth-library-nextjs-2026/) (UNVERIFIED)

### Inferences
- Better Auth + Neon Postgres keeps users in the same DB; GitHub OAuth is a small config.
- A DB table `ai_spend(day, user_id, usd)` checked before each call plus Upstash rate limit is the minimum viable budget cap; email/webhook alerting can be a cron route hitting Resend or a Slack webhook (not researched).

### Gaps
- Clerk and Upstash free-tier quotas, Better Auth's rate-limit features, and Vercel's own spend-management alerts not researched.

## 6. Spaced repetition / quiz

### Takeaway
Use **ts-fsrs** (MIT): official TypeScript FSRS scheduler, v6.0.1 (2026-11-22), supports FSRS 3 through 7, and `DefaultScheduler()` defaults to FSRS-7. Gotcha: ts-fsrs v6 requires Node >= 24 per its README for v6 and the optimizer binding.

### Cited Findings
- **open-spaced-repetition/ts-fsrs** — 913 stars, MIT, pushed 2026-12-08; releases v6.0.1 (2026-11-22). Optimizer in separate package `@open-spaced-repetition/binding` (0.6.3, 2026-11-25; FSRS-6/7; training parameters from review logs). "ts-fsrs v6 and binding require Node.js >=24.0.0". — [GitHub](https://github.com/open-spaced-repetition/ts-fsrs)
- **open-spaced-repetition/fsrs4anki** — 4,157 stars, MIT, pushed 2026-08-14; algorithm research/reference. — [GitHub](https://github.com/open-spaced-repetition/fsrs4anki)
- Small open-source flashcard apps on GitHub (MIT, active): kirill-markin/flashcards-open-source-app (125 stars), pieralukasz/true-recall (70), mattcdrake/LeetSRS (32, LeetCode spaced repetition). Reference only. — [search result](https://github.com/mattcdrake/LeetSRS)

### Inferences
- Store card state (due, stability, difficulty, etc.) per user per concept in Postgres; ts-fsrs is pure functions, trivially serverless. Verify Node 24 is available on Vercel project settings before upgrading to v6 (else pin v5).
- No quiz UI component library surfaced; build with shadcn/ui.

### Gaps
- No evaluation of quiz/question-bank React components; Node 24 on Vercel not confirmed.

## 7. Open-source interview-practice platforms

### Takeaway
No mature, popular open-source system design mock-interview platform exists; all candidates are small. **OpenMock** (Apache-2.0) is closest (system design canvas, structured AI evaluation) but has ~0 stars; **Breakscale** and **vijaygupta18/system-design-simulator** cover the simulate-and-score side. Borrow architecture ideas, not code.

### Cited Findings
- **dharbuzov/openmock** — 0 stars, Apache-2.0, pushed 2026-10-12. Open-source AI mock interview with DSA and System Design workspaces, BYOK AI providers, structured evidence-based evaluation. — [GitHub](https://github.com/dharbuzov/openmock)
- **IliaLarchenko/Interviewer** — 127 stars, Apache-2.0, last push 2025-03-16 (stale). Speech-first AI interviewer covering system design among topics. — [GitHub](https://github.com/IliaLarchenko/Interviewer)
- **vijaygupta18/system-design-simulator** — 431 stars, MIT (see section 2).
- **OpenInterviewAI (priyasingh-1001)** — 1 star, no licence detected. — [GitHub](https://github.com/priyasingh-1001/OpenInterviewAI)
- MockMe.ai has a diagram tool with AI feedback but is a paid product, not open source. — [search summary](https://www.g2.com/products/mockme/discuss)

### Inferences
- The market gap: no popular open-source product combines whiteboard + simulation + rubric grading + spaced repetition; this app would be differentiated, and there is little to reuse beyond ideas.

### Gaps
- Did not read OpenMock's source (rubric format, canvas export to LLM); did not evaluate coding-interview platforms (e.g., LeetCode-clone judges), which were out of search scope.
