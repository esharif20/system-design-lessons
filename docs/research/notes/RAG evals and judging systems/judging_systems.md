# Judging systems: code judges, simulation scorers, lessons for grading system designs

Scope note: public sources only. Several primary pages (LeetCode help, NeetCode docs, Judge0 paper, Screeps, CodinGame, Kaggle) were not retrieved; see Gaps. Unsourced background knowledge is deliberately kept out of Cited Findings.

## (1) How code judges work

### Takeaway
Judges are queue + stateless workers + a kernel-level sandbox (isolate = namespaces + cgroups) that enforce time/memory limits, then run hidden tests through a checker. Percentile "beats X%" numbers are relative to a historical distribution and are noisy by LeetCode users' own repeated-run evidence.

### Cited Findings
- isolate is a sandbox "built to safely run untrusted executables, like programs submitted by competitors in a programming contest", using Linux namespaces and control groups; it originated in the Moe Contest Environment and is used most prominently by CMS (the IOI grader). Design papers: "Isolate's design" and "grading system security" — [ioi/isolate README](https://github.com/ioi/isolate)
- Judge0 is described as a microservice-style system: API server, worker processes that run code in isolated sandboxes, PostgreSQL for submission metadata, and a queue. Its README credits isolate as a dependency. Secondary source, queue implementation not confirmed from official docs — [Hashnode write-up](https://hashnode.com/posts/running-judge0-in-cgroup-v1/684d6e434657549874bbd46a), [Judge0 repo](https://github.com/judge0/judge0)
- Judge0 changelog: default worker count set to 2x CPU cores; settings `JUDGE0_WORKERS`, `MAX_QUEUE_SIZE`; API supports sync and async submission modes (DeepWiki is auto-generated, treat as secondary) — [Judge0 CHANGELOG](https://www.github.com/judge0/judge0/blob/master/CHANGELOG.md), [DeepWiki](https://deepwiki.com/judge0/judge0)
- DMOJ judge-server runs its own sandbox, compiled natively (env vars like `DMOJ_TARGET_ARCH` control sandbox build, generic slow build on ARM otherwise); it needs no root on Linux; seccomp-less pure-ptrace mode was dropped after v3.0.2; Windows dropped after v1.4.0 — [DMOJ/judge-server](https://github.com/DMOJ/judge-server)
- Codeforces/Polygon problem prep uses testlib.h for checkers, generators, validators, interactors. Validators are "strictly required" and matter more once hacks are allowed; hacks are validated before reaching a solution; checker bugs "often lead to serious consequences". Hack tests accumulate: Codehacks dataset has 288,617 hacks over 5,578 problems — [Codeforces blog on validators](https://codeforces.com/blog/Kion_), [testlib](https://codeforces.com/testlib), [Codehacks arXiv](https://arxiv.org/pdf/2503.23466)
- Runtime percentile noise: a user ran the same official solution six times and got 208-388 ms and "faster than" from ~5% to ~94%; another saw 98th to 50th percentile with no change; percentile is described as coming from the distribution of earlier submissions and that distribution is multi-modal ("multiple peaks"). Claims about priority for non-premium users and unoptimised C++ are anecdotal — [LC discuss: variance](https://leetcode.com/discuss/general-discussion/566030/large-variance-in-runtime-performance-for-repeated-tests-of-same-answer), [LC discuss: multiple peaks](https://leetcode.com/discuss/feedback/1924033/pain-point-and-solutions-multiple-peaks-in-runtime-distribution-from-the-same-solution), [DEV: beats x% reliability](https://dev.to/ompals/leetcodes-runtime-beats-x-is-x-reliable-3j3j)
- Generic design write-ups list isolate, nsjail, gVisor as sandbox options (low confidence, secondary) — [techinterview.org](https://www.techinterview.org/post/3233465013/system-design-online-judge/?format=md)

### Inferences
- "Fast" comes from keeping workers warm and stateless, reusing compiled harnesses, and enforcing limits in-kernel rather than booting VMs. This is inference; no retrieved source states LeetCode's pre-warming.
- Percentiles on small-N or multimodal distributions are unstable; for a design judge, show absolute metrics + bands, not only a percentile.

### Gaps
- LeetCode's official percentile formula, worker infra, harness design: not public; not found. Kaggle/Kattis/Codeforces sandbox internals: not found. Firecracker/gVisor use by named judges: no source found. Judge0 paper ("Robust and Scalable Online Code Execution System") not read.

## (2) NeetCode learning UX after submission

### Takeaway
Only secondary descriptions found: explanations typically start with brute force, then optimize, with time/space trade-offs and a video walk-through.

### Cited Findings
- Explanations often cover multiple approaches, brute force first, aiming at why the solution works — [DesignGurus](https://www.designgurus.io/answers/detail/what-is-neetcode)
- Blind 75 NeetCode edition shows time and space trade-offs per problem — [Educative](https://www.educative.io/blog/blind-75-neetcode)
- Community repo convention: multiple solutions accepted if they differ in approach or complexity; first follows the channel's algorithm — [GitHub NeetCode-Solutions](https://github.com/Prajjwal-Chauhan/NeetCode-Solutions)

### Inferences
- Map to design practice: after a run, show reference designs ordered by complexity/cost (naive single node -> cache -> queue -> sharded), each with the failing check it fixes.

### Gaps
- No official NeetCode doc on layout; not verified directly.

## (3) Simulation/puzzle platforms: what is measured and compared

### Takeaway
Pass/fail check suites (devmaxx), deterministic exact-answer (Advent of Code), and multi-metric percentile histograms against all players (Opus Magnum) are the three patterns found.

### Cited Findings
- devmaxx Advent of System Design: 31 days, 184 stars total; each day has Part 1 quiz (a star per correct first-try answer) and Part 2 Build ("Tune the setup and run the sale. Pass every check for the gold star"). Day 9 "Ticket flash sale": goal "never oversells and stays up through the rush". The individual check definitions and the simulation internals are not shown on the public pages — [devmaxx.dev/advent](https://devmaxx.dev/advent), [day 9](https://devmaxx.dev/advent/day/9)
- Opus Magnum: after each level a histogram shows cost, cycles, area, one score each. Data per puzzle = per user, lowest cost, lowest cycles, lowest area across all of their solutions (so you compete against combined bests, not single solutions). Players can't be left of the peak on all three at once — [biggieblog](https://biggieblog.com/tracking-the-global-opus-magnum-records/)
- Opus Magnum "Top Percentile" view shows the value 1% down the sorted list instead of the record, because records can be cheated (overlapping parts; a since-patched glitch starting the sim with output unplaced so it counted as solved at cycle 1); the author says top percentile is unlikely to be cheated since players outnumber cheaters 100x+ — same source
- Community Pareto leaderboards use "measure points": @6 (metrics measured when 6th output drops), @0 (time-invariant, e.g. cost), @INF (limit as cycles go to infinity); frontiers mixing incompatible measure points "generate monsters" -> a "pareto manifold split" — same source. Tie-break conventions (cycles then cost then area; "sum") per fan accounts — [search summary of fan sources](https://biggieblog.com/tracking-the-global-opus-magnum-records/); histogram leftmost bar may not be the record ([Steam thread](https://steamcommunity.com/app/558990/discussions/0/3800524254170628358))
- Advent of Code: every problem has a solution completing in at most 15 s on ten-year-old hardware; checks are against the answer, examples given in the puzzle for self-test — [AoC about](https://adventofcode.com/2024/about)
- LeetCode SQL/HackerEarth SQL: HackerEarth runs query on test data and compares with expected output; LeetCode statements say "return in any order" or specify sorting, implying order-insensitive compare unless ORDER BY required (inference from statements, not official) — [HackerEarth SQL judge](https://hackerearth.com/docs/wiki/developers/sql-judge)

### Inferences
- Opus Magnum shows the winning UX: deterministic sim, several scalar metrics, each placed on a population histogram, with a "best per user per metric" population.
- Time-varying metrics need a defined measurement point (like @6), analogous to "after N seconds of load profile".

### Gaps
- Not researched or no source retrieved: Screeps, CodinGame, Factorio-like, Breakscale/PaperDraw challenge modes, Kaggle leaderboards, SpaceChem. devmaxx check logic and run time unknown.

## (4) Anti-gaming and non-determinism

### Takeaway
Robust tactics seen: hidden tests/validators, per-user instances, percentile instead of record, and logging suspicious cross-user results.

### Cited Findings
- CTF per-team dynamic flags: GZCTF substitutes `[TEAM_HASH]` (from salt + challenge ID); validation requires the placeholder to stop static flags; rCTF records another team's valid flag as a "cheated" solve. PicoCTF 2014 study: ~0.8% of flags copied, 14% of teams submitted at least one shared flag — [GZCTF docs](https://www.mintlify.com/GZTimeWalker/GZCTF/concepts/challenges), [rCTF](https://rctf.osec.io/providers/flags), [search summary of PicoCTF paper](https://par.nsf.gov/servlets/purl/10423196)
- Codeforces: hacks add adversarial tests, validated first — see (1).
- LeetCode runtime noise: see (1).

### Inferences
- Seed the simulator per-submission-class (fixed seeds for scoring, hidden seeds for held-out variants); run N seeds and report median plus a tolerance band; make pass thresholds have margin so noise does not flip verdicts.
- Hidden "variant" load profiles guard against overfitting to the visible scenario.

### Gaps
- No public sources found on seeds/tolerance in code judges or Screeps/CodinGame.

## (5) Lessons for grading a system design (all inference from above)

### Takeaway
Treat a "test case" as scenario = load profile + failure injection + invariants; return pass/fail per check plus multi-metric results compared to a reference population.

### Inferences
- Test case: {arrival curve (steady, spike, flash sale), fault script (node kill, latency, partition), invariants (no oversell, no lost writes, SLO p99 < X), seed}. Correctness invariants are hard gates (like Wrong Answer); cost and p99 are optimization metrics (like runtime/memory).
- Verdict ladder as in judges: Compile/invalid diagram -> Invariant violated -> SLO miss -> Accepted, then show cost/p99/availability.
- Display: one histogram per metric vs reference designs and past submissions (Opus Magnum), a cost-vs-p99 scatter with Pareto front; keep the Pareto axes to metrics measured at the same point.
- Population statistic: per-user best per metric, and show a 1%-style trimmed reference to resist forged results (client-side sim is cheatable; server re-verification of top results is needed, which matches Opus Magnum's cheating history).
- Under ~1 s in browser: event-driven discrete-event sim with analytic/queueing approximations, fixed-step coarse time, simulate a few thousand requests aggregated into cohorts rather than per-request, run in a Web Worker, precompute reference results, cache by diagram hash + seed.
- Post-run learning: ordered reference solutions (NeetCode-style), each tied to the check it fixes.

### Gaps
- None of the above is validated by a retrieved source; the 1 s budget techniques are engineering judgment.
