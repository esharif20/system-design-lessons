# Competitive landscape: system design practice tools (as of 9 Dec 2026), brief to falsify the gap claim

Method: ~12 tool calls. Fetched vendor pages directly (curl text extract); web search for the rest. SPA/login pages that rendered no content are marked UNVERIFIABLE. Vendor marketing is self-reported, not independently tested.

## Gap claim verdicts (the four sub-claims)

### Takeaway
Claim 1 is PARTIALLY FALSIFIED (one product, LLM Architect, simulates RAG/LLM pipelines with TTFT, p99, cost per request, hallucination risk and safety score; it is young and its depth is unverified). Claim 2 is PARTIALLY FALSIFIED (general simulators run designs; AI mock interviewers do not; no one joins both). Claim 3 is PARTIALLY FALSIFIED (EngMock "My Scenarios" turns your own notes into a mock; nothing ingests a book chapter specifically). Claim 4 HOLDS (no product found that has you critique a flawed AI-generated design), with the caveat that Educative has an AI "evaluate your answer" exercise, which is the opposite direction. The headline "nobody lets you design an AI-native system, run it against numbers, and defend it" is NOT cleanly true: LLM Architect covers design+run+score; the "defend" (voice interrogation) half is absent there.

### Cited Findings

**Claim 1: no simulator treats LLM/retriever/vector DB/agent as component with token cost, latency distribution, failure rate, eval scores. Verdict: PARTIALLY FALSIFIED**
- LLM Architect (llmarchitect.ai) is a browser canvas with components: API Gateway, Auth, Rate Limiter, LLM Workers, Vector Databases, Rerankers, Context Builders, Guardrails, Streaming Gateways, Trace Collectors, Metrics Stores, Eval Engines. Simulates RAG (embeddings, vector search, rerank, grounding), reports TTFT, p99 latency, throughput, cost per request, hallucination risk, safety score; request trace viewer; guided challenges with scored feedback — [llms.txt](https://llmarchitect-simulator.pages.dev/llms.txt)
- Same product: Free = one beginner challenge, two templates, sim engine, trace viewer; Pro = all challenges, templates, progress, certificates, saved architectures. Pro price not extracted (pricing page is JS-rendered) — [llms.txt](https://llmarchitect-simulator.pages.dev/llms.txt)
- Sitemap shows pages dated May-June 2026 (very young; no Product Hunt/HN listing found, operator unidentified) — [sitemap](https://llmarchitect.ai/sitemap.xml)
- Residual gap vs claim: LLM Architect lists no explicit per-component failure-rate or latency-distribution modelling beyond p99, and no agent/tool-loop component or inference gateway/KV-cache modelling in its description. UNVERIFIABLE without using the app.
- Cost-only calculators: LLM Token Cost Simulator (token volume, I/O ratio, RAG/Agent archetypes, prompt caching) — [swiftpackageregistry](https://swiftpackageregistry.com/rusad/llm-token-cost-simulator) (snippet from search; not fetched). Token Efficiency MicroSims: 44 interactive sims incl. RAG pipeline with live cost annotations, sliders for top-K/reranker N — [dmccreary](https://dmccreary.github.io/token-efficiency/sims/) (search snippet; not fetched)
- Research-grade LLM serving simulators exist but are not practice tools: Vidur (Microsoft, capacity planning) — [GitHub](https://github.com/microsoft/vidur), [paper](https://arxiv.org/abs/2405.05465v1); LLMServingSim (KAIST; 2.0 adds heterogeneous/disaggregated serving and power) — [arXiv](https://arxiv.org/html/2602.23036). llm-viewer: no result found.
- General (non-AI) simulators that really run designs: Breakscale (discrete-event sim, 32+ components, retry storms, circuit breakers; browser, VS Code, MCP server; ~2.6k stars) — [GitHub](https://github.com/xevrion/breakscale); Crucible (23 components, inject failures, Go->WASM, MIT) — [GitHub](https://github.com/Isidorsson/crucible); PaperDraw.dev (Show HN mirror, 2 Mar 2026; LB/cache/DB/queue, configurable throughput/latency, traffic spikes) — [HN Showcase](https://hnshowcase.com/post/47218878/paperdraw-dev-a-system-design-simulator). None of the three mention LLM/RAG components in the pages read (Breakscale README grep showed no LLM component; Crucible same).
- Other simulator names surfaced: systemInPain (Product Hunt), Chinilla, ServerSloth — [search result](https://www.producthunt.com/p/systeminpain/systeminpain) (not fetched). SDSim peerlist listing (Sandbox Mode, guided challenges) — [peerlist](https://peerlist.io/adityaojha/project/systemdesignsimulator) UNVERIFIABLE (Cloudflare challenge). Systemlands, SystemGrid: no results found, UNVERIFIABLE.
- system-designer-rs: puzzle game mixing system design and programming (Rust); README shows Client/Server components with endpoint handler API; no AI components — [GitHub](https://github.com/dmackdev/system-designer-rs)
- Devmaxx Advent of System Design: 31 daily "Build" puzzles (Dec 2026), with "Day 28: AI - Serving an AI app" (opens 28 Dec, not yet playable as of 9 Dec); a Day 5 "Load" and Day 9 "Ticket flash sale" are playable. Mechanics of the Build mode (does it simulate?) UNVERIFIABLE from the page text — [devmaxx](https://www.devmaxx.dev/advent). Devmaxx also sells 40-60 day courses incl. AI engineering (mobile app).
- Hello Interview: no simulator; Guided Practice is stepwise problems with instant feedback (45 SD/LLD questions); no evidence it runs designs — [pricing](https://www.hellointerview.com/pricing)

**Claim 2: AI mock interviewers grade talk and diagrams but never run the design. Verdict: PARTIALLY FALSIFIED (holds for every interviewer product checked; falsified only in that simulators exist separately)**
- EngMock: voice + whiteboard-aware interviewer, evidence-based scored report; capacity reasoning is graded from candidate estimates, not run. 43 live scenarios "cover classic distributed systems, AI infrastructure, agent systems, security, reliability" — [EngMock](https://engmock.com/system-design). No simulation mentioned. Question bank shows candidate-reported AI prompts (e.g. "Design an Agent for Internal Document Search", Google L5 AI/ML) — [question bank](https://engmock.com/question-bank)
- Scrimm: voice + whiteboard, two modes (Interview, scored; Tutor, hints); includes a back-of-envelope estimate panel (peak QPS, bandwidth, storage) that is a calculator, not a run — [Scrimm](https://scrimm.ai)
- Mockingly: canvas + AI interviewer + "readiness score" for fault-tolerance, scalability, latency; free tier; blog guides on RAG and LLM gateway design — [Mockingly](https://mockingly.ai). Scoring is AI judgment, no run evidenced.
- SysRound: whiteboard, interviewer "Alex", scorecard quoting candidate words — [SysRound](https://sysround.com)
- Codemia: AI interviewer (spoken), follow-ups, scored report with hire call, peer sessions; interactive whiteboard — [Codemia](https://codemia.io)
- sysdesign-board: open-source MCP server turning Claude/ChatGPT into interviewer on a hand-drawn canvas with 27 components (incl. ML); structured diagram read, scoring; runs locally — [GitHub](https://github.com/tGhattas/sysdesign-board)
- Hello Interview Live Practice: 35-minute AI interviews with report and replay, "calibrated against 10,000+ human-led mocks" — [HI Live](https://www.hellointerview.com/live)
- LeetSys: AI feedback, prompt library (news feed, chat, payments, etc.), no AI-native prompts listed on the landing page — [LeetSys](https://leetsys.dev)
- BlackboardLM (blackboardlm.com) returned a 14-char page; ExpInterview landing returned only FAQ headings (what is it, free?, how AI interviewer works, topics, languages). Both UNVERIFIABLE for depth.

**Claim 3: nothing turns a book chapter into a practice scenario. Verdict: PARTIALLY FALSIFIED**
- EngMock "My Scenarios" turns your own questions and notes into private mock interviews (system design, algorithms, OOD, AI-assisted coding), also creatable via MCP from an AI coding assistant; requires credits or Unlimited plan — [EngMock features](https://engmock.com/features). Notes, not a book chapter ingestion; no source-grounded generation or citation back to chapter evidenced.
- Educative Grokking Modern System Design: AI-powered requirements exercise at the start of chapters, 10 AI mock interviews with rubrics, AI tutor per lesson — [Educative blog](https://www.educative.io/blog/grokking-modern-system-design-ai-era-update). Content-bound to their own chapters, not the user's.
- Web search found no product that converts a user-read chapter into a scenario; only DIY LLM prompting advice — [DesignGurus](https://www.designgurus.io/answers/detail/how-do-you-use-ai-to-prepare-for-a-system-design-interview)

**Claim 4: no practice asks you to direct or critique an AI architect. Verdict: HOLDS (not found; absence of evidence)**
- No product found with a red-team-the-flawed-AI-design mode. Search returned only practitioner posts on using LLMs as red-team critics of your own design — [HackerNoon](https://hackernoon.com/let-ai-models-fight-over-your-architecture), [arXiv 2606.01490](https://arxiv.org/html/2606.01490v1)
- Nearest adjacent: Hello Interview has a "Code Review" Guided Practice track (name in nav; whether it covers AI-generated code or design UNVERIFIED) — [HI pricing](https://www.hellointerview.com/pricing); Hello Interview AI Coding track; EngMock "AI-assisted coding" and Shopify AI Coding interview type; Educative AI-evaluates-your-answer (opposite direction).
- Risk: EngMock/Hello Interview "AI Coding" rounds train working with an AI, so a close-by launch is plausible.

### Inferences
- The strongest threat to the gap claim is LLM Architect: it already does "design, run, score" for AI-native architectures. What it appears to lack (per its own description) is voice defence/interrogation, source-grounded scenarios, red-team mode, and agent/inference-gateway depth. Wedge: the combination, not any single feature.
- EngMock's AI infrastructure/agent mocks are real content but graded talk-and-diagram; claim 2 holds against it.
- The simulator class (Breakscale, Crucible, PaperDraw) is mature and open source; adding an AI-component library (token cost, TTFT, failure and eval-score distributions) is the obvious extension and is cheap for a competitor.
- Table stakes now: canvas whiteboard, voice AI interviewer with follow-ups, rubric score report with replay, free tier or free credits. Differentiators: running the design, MCP/BYO-key, own-question scenarios, company-reported question banks.

### Gaps
- Could not read Codemia "Agentic AI" problem pages (landing says 18 Agentic AI problems, "Agent Architecture Design, Safety and Guardrails, AI-Powered Evaluation") or Codemia pricing (page empty without JS). Whether those problems are run is not evidenced; landing implies AI-graded text/whiteboard.
- Hello Interview: Guided Practice AI/LLM problem list not enumerated; ML System Design track exists (nav). No evidence of design execution.
- LLM Architect pricing, operator, and real simulation depth unverified; one search summary suggested canonical domain llmarchitect.dev, contradicted by llms.txt (llmarchitect.ai).
- Not checked: SDSim/SystemGrid/Systemlands/paperdraw internals for AI components; ByteByteGo has no interactive element found (book + online reader).
- Product Hunt / Show HN 2026 AI-system-design launches: only PaperDraw (Mar 2026) and generic simulators surfaced; no AI-native launch on those sites found, not exhaustively searched.

## Per-tool entries

### Takeaway
Mock interviewers cluster at free to about $40/month; simulators are free/open source; GenAI courses sit at book/subscription prices. Only LLM Architect combines AI components with simulation.

### Cited Findings
- **Hello Interview** — AI Live Practice (35 min, report+replay): $10 for 1, 3 for ~$23-ish (not extracted), 6 for $46; Premium $47/mo, $89/yr, $299 lifetime, includes 66 Guided Practice problems, AI tutor, 1-10 Live interviews. Runs designs: no. AI-native: ML System Design track (UNVERIFIED depth) — [live](https://www.hellointerview.com/live), [pricing](https://www.hellointerview.com/pricing)
- **Codemia** — 5 categories incl. ML System Design (20+ problems) and Agentic AI (18 problems, marked unique/new); AI interviewer, peer mocks. Pricing UNVERIFIABLE (page empty) — [Codemia](https://codemia.io)
- **EngMock** — 43 scenarios (27 from candidate reports), 2 free credits; credit packs $15 (5), $35 (15), $85 (40); Unlimited $9.99/mo with your own AI API key (provider cost about $2.50-5 per 45-60 min interview); also coding, OOD, AI coding tracks, VS Code mode, MCP server — [system-design](https://engmock.com/system-design), [pricing](https://engmock.com/pricing)
- **Scrimm** — voice+whiteboard, 15 free interviews/month, Pro $10/mo unlimited; frames human mocks at $160/hr — [Scrimm](https://scrimm.ai)
- **Mockingly** — free forever tier; Pro $29/mo (1 mo), $19.67/mo (3 mo), $7.42/mo (12 mo); blog RAG and LLM-gateway guides (Aug-Sep 2026) — [Mockingly](https://mockingly.ai)
- **SysRound** — first 10-min round free, $39/mo for 4 rounds, $29 per extra round; question library and coding free — [SysRound](https://sysround.com)
- **LeetSys** — free start, pricing page not read — [LeetSys](https://leetsys.dev). **BlackboardLM, ExpInterview** — UNVERIFIABLE.
- **sysdesign-board** — free, open source, runs on your own Claude/ChatGPT subscription — [GitHub](https://github.com/tGhattas/sysdesign-board)
- **Breakscale / Crucible / PaperDraw / system-designer-rs** — free/open source (Crucible MIT); see claim 1.
- **Devmaxx Advent** — free daily puzzles in Dec 2026 (price not stated on page).
- **ByteByteGo GenAI System Design Interview** — book (Aminian and Sheng, 2024), 10 case studies incl. RAG, ChatGPT-style assistant, text-to-image/video; web reader 11 chapters; static content — [ByteByteGo](https://bytebytego.com/courses/genai-system-design-interview/introduction-and-overview)
- **Educative Grokking GenAI System Design** — 73 lessons, 49 quizzes, 4 AI mock interviews with rubrics, AI tutor; modules incl. serving, RAG, evaluation/guardrails, agentic building blocks; worked cost lesson ($0.02/query, P95 TTFT <=500 ms at 1M queries/day); price not extracted — [Educative](https://www.educative.io/courses/generative-ai-system-design), [cost lesson](https://www.educative.io/courses/generative-ai-system-design/design-for-cost-at-1m-queries-a-day)

### Inferences
- Pricing bands: free (Mockingly, Scrimm 15/mo, Breakscale, sysdesign-board); $10-$40/mo (Scrimm Pro $10, EngMock $9.99 BYOK, Mockingly $7-29, SysRound $39); per-session $2-$29 (EngMock ~$2-3 credit, HI $7.67-10, SysRound $29); lifetime/annual content $89-$299 (HI); human mocks about $160/hr per Scrimm's claim.

### Gaps
- Educative course price and Codemia price not extracted.
