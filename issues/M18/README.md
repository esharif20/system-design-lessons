# M18: Interview-level designs, and show how the run works

Owner yes, 12 Dec 2026, to all three questions:
1. Every problem gets a full interview-level design. Hello Interview's breakdowns are the bar for depth; the designs are our own, in our own words. The guided tour is rebuilt on the full URL shortener.
2. A + B for trust:
   - A: show the workings in the app (each box's profile and its source, a request trace, machines filling up, and a "How accurate is this?" page);
   - B: compare the simulator with real Postgres, Redis and Cassandra in Docker, locally, once.
3. Call it is re-tuned on the full designs.

Reading of "all questions": the 12 real-system problems first. The 18 pattern drills stay one-concept drills unless the owner says otherwise.

Rules:
- No database change and no new AI call.
- Book text never appears.
- UK spelling.
- Motion respects prefers-reduced-motion.
- Any src/sim change runs the hidden sim gate before ready (the plan says how).

**Every box earns its place.** In a full reference design, each box either:
- changes a check's result when removed, with a test proving it; or
- is visibly marked "checked by the review, not the run".
No decoration that pretends to be simulated.

| Issue | What | Lane |
|---|---|---|
| GH-114 | Show the workings: box profile and source, request trace, machines, accuracy page | w |
| GH-115 | Full URL shortener design (the template), and Call it re-tuned on it | f |
| GH-116 | Full designs for the other 11 problems, fanned out after GH-115 lands | f, f2, f3 |
| GH-117 | Guided tour on the full URL shortener, staged arrows, and the board fixes at 1100 px and 390 px | t |
| GH-118 | Simulator vs real software in Docker (run alone, at the end) | w |
| GH-120 | A reference design you can read: big, laid out in paths, labelled arrows | c |
