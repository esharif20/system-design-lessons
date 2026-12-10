# GH-48b Test cases where every part of a good design matters

Lane s. From #71's ablation list: at chapter 1 loads the database alone keeps home_timeline under budget, so hybrid's cache and queue, and fanout-on-write's queue->cache arrow, are invisible to the marking; and one LLM call answers `ask` within budget, so guard/plan/draft are invisible.
- Home timeline: add or retune test cases grounded in the book's Twitter numbers (e.g. a full-scale peak near the book's 300k reads/s scaled to the scenario, or a growth case) so a design without the cache, or without the asynchronous fan-out, fails a check. Reference verdicts must still order worst to best.
- LLM latency budget: guard, plan and draft are quality parts, not latency parts. Either add a code-checked rubric requirement (the guard must sit before the drafter on the ask path; the planner's output feeds the drafter) or mark them as rubric-only in the ablation list with a reason. No invented latency penalty.
- Shrink the pinned blind list in the ablation test accordingly; every remaining entry carries a reason.
Hold: hidden gate 16/16 (I run it); scene bind numbers unchanged; DES and analytical agree; any new number is labelled ours and cited by section where the book has it.
Verify: `pnpm vitest run src/sim src/contracts content src/scene`
