# M17: Call it on every problem

Owner, 12 Dec 2026: "roll it out to the other problems". The pilot (M16) is on slice.url-shortener.redirect-storm.

The code is already generic. BuildMode shows **Call it** wherever `scenario.shift` exists (src/slices/BuildMode.tsx:203). The review shows `bars` wherever a rubric item has them. So the rollout is mainly content plus tests.

Every problem gets:
1. A `shift` in its scenario.json: `{ id, label, op, factor, referenceDiff }`, as in content/slices/url-shortener/redirect-storm/scenario.json:439.
2. `bars` (mid, senior, staff) on every rubric item in its hidden.json, as in content/slices/url-shortener/redirect-storm/hidden.json:92.

Rules for every issue:
- No database change, no new AI call, no src/sim change. If a shift cannot work without a sim change, report blocked.
- Book text never appears. Bars are in our own words; no outside rubric's text.
- UK spelling.

## The shift must be honest (lessons from the GH-104 review)
- The shift scales one operation that the problem is about. The label says what happened in plain words, e.g. "Saves arrive five times as fast".
- On each variant ("", "@2", "@3"), `markFix(ref, ref, ...)` must return `{ ok: false, broke: "shifted" }` for the slice's best reference solution, with the check named.
- A real reference fix, written in the test as a graph function, must pass on seeds 1–3 and every variant. It must return `ok: true, spare: []`, with `changes.length === referenceDiff`.
  - It must pass because the design holds, not by a loophole. For example, a queue that never drains still fails "Queues keep up with what arrives".
- One plausible wrong fix must be rejected, with a test.
- The breaking-point call must find a stable point on the reference, within one step across seeds 1–3 (as in src/slices/sweep.test.ts).

Verify for every lane: `pnpm vitest run src/practice/calls src/content src/slices src/review`

| Issue | Problems | Lane |
|---|---|---|
| GH-109 | rate-limiter, notifications, consistent-hashing, unique-id-generator | a |
| GH-110 | metrics-monitoring, search-autocomplete, ai-assistant, player-profiles (twin) | b |
| GH-111 | ticketing, video-streaming, ride-hailing | c |
| GH-112 | Code-marked settlers for rubric items a graph settles | c |
