# Review: 0b7b6d5 (GH-9 budget ledger, caps and alerts)

Scope: `git show 0b7b6d5` (src/budget/{budget.config,prices,ledger,alerts}.ts and tests), checked against
issues/M1/GH-9.md, src/contracts/{api,money}.ts, docs/adr/0007-budget-cap-and-alerts.md and docs/costs.md.
Line numbers are from the files at 0b7b6d5. Read-only review. No code was changed and no tests were run.

## What holds up

- **Atomic reservation under Postgres READ COMMITTED.** `ledger.ts:52-61`: `pg_advisory_xact_lock` comes first in the
  transaction. Then come the totals read and the insert. Under READ COMMITTED each statement takes a fresh snapshot,
  so the read after the lock sees the previous holder's committed insert. Concurrent `reserve()` calls therefore cannot
  both pass the monthly or daily cap. This is correct on Neon (WebSocket `Pool` in `src/db/index.ts`, which supports
  interactive transactions).
  - `settle()` runs without the lock, which is safe for locking: it changes one row and does not check a cap.
  - Cost can exceed the reservation (`ledger.ts:88`, and S2). That is an estimate problem, not a locking one.
  - Caveats: the isolation level is not pinned (S10), and the PGlite test does not prove the lock works (T1).
- **Units.** Everything is integer microdollars. `$ per 1M tokens x tokens = micros` is right (`prices.ts:20`).
  GBP caps are converted once, with `USD_PER_GBP` from contracts (`budget.config.ts:4`): 39,150,000 and 1,305,000,
  both tested. The caps use `Math.round`, where floor would be the strict choice, but the difference is under
  1 micro. `reserve` rounds up (`ledger.ts:49`), and `costMicros` and `worstCaseMicros` round up per step.
- **Cache tokens.** `costMicros` prices `noCache`, `cacheRead` and `cacheWrite` separately (`prices.ts:26-31`).
- **Day and month boundaries.** They are UTC everywhere: `dayStart`/`monthStart` (`ledger.ts:11-14`), `monthKey` for
  the alert log, and `createdAt` comes from the same `now`. That is consistent. Rows count on the day they were
  reserved, even when settled after midnight.
- **Settle twice.** The second call cannot double-count: the update is guarded on `status = 'reserved'`
  (`ledger.ts:85`). It throws, which is a deliberate choice rather than idempotent behaviour. It is tested.
- **Alert dedupe.** The `(month, threshold)` primary key plus `onConflictDoNothing` means only one concurrent
  request claims each threshold.
- **Gemini Flash-Lite prices** ($0.25/$1.50) match the docs/costs.md citation, and the doc's "$0.008" grade estimate
  recomputes exactly (8,000 micros). Billing Gemini cache tokens at the full input rate can only overstate.
- **3 sessions per person per day.** This commit only adds the constant (`budget.config.ts:9`). Enforcement and the
  `daily_limit` acceptance belong to GH-10, so their atomicity cannot be reviewed here. It is not a GH-9 defect.

## Spec

### S1 (major): a failed call is settled at 0 even when the provider billed it. `ledger.ts:75`, `ledger.ts:80`, `ledger.ts:93-108`
This challenges a documented decision: `ledger.ts:75` and `ledger.ts:93-95` say on purpose that "a call that fails
before any usage is reported settles at 0".
- **What goes wrong:** a `generateText` call can hit a network timeout or an abort after Anthropic has already
  generated (and billed) up to `max_tokens`. A stream can also be cut off mid-way. In each case `track` never runs,
  the row settles at 0 and the whole reservation is released.
- **Why it matters:** repeated failures like this make real spend invisible to the ledger. The £1 daily and £30
  monthly caps then stop holding, against ADR 0007's "settle the exact cost" and the issue's "cannot pass a cap".
- **Fix:** when the call was attempted and usage is unknown, settle at the reserved worst case (or leave the row
  reserved). Settle at 0 only when the call provably never reached the provider.
- **Test:** `withBudget(deps, {worstCaseMicros: 100_000}, async () => { throw new Error("timeout") })`, then expect
  the row's cost to be 100,000, not 0. The test at ledger.test.ts:78 only covers the case where `track` ran first.

### S2 (major): the worst case undershoots for multi-step calls. `prices.ts:37-41`
`worstCaseMicros` multiplies one step's cost by `steps`. In a tool loop the prompt grows on every step (earlier
outputs plus tool results), and the long-context rate is picked from the first prompt only.

Worked case for Haiku, `promptTokens: 95_000, maxOutputTokens: 4_000, steps: 3`:
- **Reserved:** 3 x (95,000 x 0.125 + 4,000 x 0.5) = 41,625 micros.
- **Actual, uncached, no tool output:** the prompts are 95K, 99K and 103K tokens. Step 3 crosses 100K and pays the
  5x rate. The total is 11,500 + 11,900 + 61,500 = 84,900 micros, about 2x the reservation.
- **Actual, with 2K-token tool results:** step 2 already crosses 100K. The total is about 135,500 micros, about 3.3x.

An undershoot like this lets concurrent reservations pass a cap. The reviewer has three tools (api.ts: read_canvas,
run_simulation, get_fact), so it will be multi-step.
- **Fix:** take `promptTokens` as the per-step maximum, or add `(k-1) x (maxOutputTokens + maxToolResultTokens)` for
  step k, and pick the rate from that.
- **Test:** for the case above, check that `worstCaseMicros >= costMicros` of the three step usages. The test at
  prices.test.ts:51 only checks `worst x 3`.

### S3 (major): the alert path is not isolated from the spend path. `ledger.ts:66`, `ledger.ts:71`, `ledger.ts:89`, `alerts.ts:21`, `alerts.ts:40`, `alerts.ts:47`
Mail errors are caught, but two other things can go wrong.

**Hung send (the likelier trigger).** `mailer.send` is awaited with no timeout (`alerts.ts:21`, `alerts.ts:40`). This
happens after the reservation has committed but before `reserve` returns. A hung Resend request therefore holds
`reserve` until Vercel kills the function. That leaves two problems:
- an orphaned reservation, held at worst case for the rest of the month (S8);
- a claimed alert slot whose email never went out (S5).

**DB errors propagate.** DB errors inside `checkAlerts` are not caught, including the compensating `delete` at
`alerts.ts:47`.
- **In `reserve`:** the reservation is committed, but `reserve` throws before returning `{id}`, so it is never
  settled.
- **On the refusal path (`ledger.ts:66`):** the intended 503 `budget_exhausted` becomes a 500.
- **In `settle`:** `settle` runs inside `withBudget`'s `finally`. A throw there replaces a successful, billed model
  result with a 500, or masks the call's own error.

**Fix:** wrap `checkAlerts` in a try/catch with a timeout in both places, or run it after the response (for example
`after()`/`waitUntil`).

**Test:**
1. A db wrapper whose `insert(alertLog)` throws. Expect `reserve` to still resolve with an id, and `withBudget` to
   still return the call's value.
2. A mailer that never resolves. Expect `reserve` to resolve within the timeout.

### S4 (minor): the 100% alert can fire below 100% and use up the month's slot. `ledger.ts:56,66`, `alerts.ts:36`
`exhausted=true` is passed whenever `spent.month + worst > cap`. That happens as soon as one worst case does not fit,
even far below 100% of the budget.
- **Failing case:** spend at 60% of the cap, and one request with a worst case of 45% of the cap. It is refused with
  `budget_exhausted` (HTTP 503, "used up until next month"). The 100% email "AI is off for everyone but you" is sent
  and the `(month, 100)` slot is claimed.
- **Consequence:** smaller requests keep passing, and the real 100% crossing later sends nothing.
- **Mitigating factor:** in practice the £1 daily cap keeps worst cases small, so this needs a single large
  reservation.
- **Fix:** send the 100% alert only when `spent.month >= cap - smallestUsefulReservation`, or only when actual
  spend reaches 100%.
- **Test:** seed 60%, reserve 45% of the cap, then expect no "used up" email.

### S5 (minor): alerts are claimed before they are sent. `alerts.ts:37-47`
The alert slot is claimed, then the email is sent.
- **Lost alert:** if the function is killed between the claim and the send (Vercel timeout or deploy), the alert is
  never sent.
- **Double send:** if Resend accepts the email but the client sees a timeout or error, the slot is deleted and the
  next request sends it again.
- **Context:** the issue asks for "once per threshold per month". The code's comment knowingly prefers a late alert
  to a lost one, but the kill case loses it anyway.
- **Fix:** add a `sent_at`-null state with a retry: claim, send, then mark sent; later requests retry claims that are
  still unsent and older than N seconds.
- **Test:** insert an `alert_log` row in the unsent state, dated 60 seconds ago. Expect the next `reserve` to send it
  exactly once.

### S6 (minor): alerts fire on reserved worst case rather than spend. `alerts.ts:31`, `ledger.ts:17`
This is tested, intended behaviour: ledger.test.ts:99-101 asserts that a reservation sends the 50% alert. But a
burst of concurrent reservations can cross 50% or 80%, send the email and claim the slot, then settle well below the
line. The email's "Spent £X" is overstated, and the real crossing later is silent.
- **Test:** seed 45%, reserve 6% worst case, settle at 1%, and expect no 50% email, or at least wording that says
  "reserved".

### S7 (minor, spec deviation): the owner also bypasses the daily cap. `ledger.ts:55-58`, ledger.test.ts:55, ledger.test.ts:121
The issue says "Owner exempt at 100%". ADR 0007 says "At 100%, AI switches off for everyone but the owner". The code
skips both the monthly and the daily £1 check for the owner, and the test at :55 encodes this: 500,000 against a
400,000 daily cap. Either narrow the exemption to the monthly cap, or write the daily exemption into ADR 0007 and
docs/costs.md.
- **Test:** an owner request whose month spend is under the monthly cap but whose day spend plus its worst case is
  over the daily cap. Assert the intended result (`global_cap` if narrowed, `ok` if documented).

### S8 (minor): reservations that are never settled are held for the whole month. `ledger.ts:17`
If a function is killed before `finally` runs (Vercel maxDuration, OOM, or the hang in S3), the row stays `reserved`
and counts at its worst case until month end. There is no sweeper. This is the safe direction: nothing is
under-counted. But a few orphans on one day can trip the £1 daily cap for everyone.
- **Fix:** add a sweeper (cron or on reserve) that settles rows reserved more than maxDuration ago at their
  reserved amount, and marks them so they can be audited.
- **Test:** insert a reserved row from 10 minutes ago, run the sweep, and expect it settled at its reserved amount
  and flagged.

### S9 (latent, minor): `withBudget` does not fit streaming. `ledger.ts:96-109`
api.ts says `/api/review` streams. If a caller wraps `streamText`, the call returns immediately and usage arrives in
`onFinish`, after the `finally` has already settled at 0. A late `track` call is silently ignored. There is no caller
yet, but the API invites the mistake.
- **Fix:** make `track` throw after settle, or take a usage promise.
- **Test:** call `track` after `withBudget` has resolved, and expect a throw (or the usage to be recorded).

### S10 (minor, hardening): the isolation level is not pinned. `ledger.ts:52`
The lock is correct only under READ COMMITTED, which is the default on Neon. Under REPEATABLE READ or SERIALIZABLE,
the snapshot is taken by the first statement (the lock `select`) before the lock wait. The totals read would then miss
the previous holder's insert, and the cap race returns. Pass `{ isolationLevel: "read committed" }` to
`db.transaction` explicitly.
- **Test:** on real Postgres, set `default_transaction_isolation = 'repeatable read'` on the role, then run the
  concurrency test in T1. It should still pass once the isolation level is pinned.

### S11 (minor): Haiku prices cannot be traced to the cited source. `budget.config.ts:27-33`
- **Base rates:** docs/costs.md gives no per-token rates for Claude Haiku 5.5 ($0.10 in, $0.50 out, $0.01 cache read,
  $0.125 cache write). They are consistent with the doc's "about $0.02" session estimate. Recomputed from the table:
  25 x (4,800 x 0.1 + 7,200 x 0.01 + 300 x 0.5) = 17,550 micros, about $0.018.
- **Long-context tier:** the tier at `budget.config.ts:32-33` (over 100K tokens at 5x) appears nowhere in costs.md or
  the ADR.
- **Verdict:** untraceable, not shown to be wrong. If the tier is wrong it errs high.
- **Fix:** add the Haiku rates and the long-context rule to the costs.md "Variable" basis, with the pricing URL and
  date.
- **Test:** a test that pins each `PRICES` entry to the numbers in costs.md, so changing one without the other fails.

### T1 (major, acceptance test gap): the concurrency test cannot detect a race. ledger.test.ts:41-46, src/db/testing.ts:10
This is the issue's own acceptance criterion: "20 concurrent reservations against a cap admit exactly as many as
fit". PGlite is a single connection, so the test passes with or without the advisory lock. The atomicity claim above
rests on reasoning, not on this test.
- **Suggested test:** run the same test against a real Postgres (a Neon branch or a testcontainer) with a Pool of 10
  or more connections, gated on `DATABASE_URL`. Also a mutation check: remove the lock line and confirm the test fails.

## Standards

No CODING_STANDARDS.md or CONTRIBUTING.md. AGENTS.md only covers Next.js docs. Only the smell baseline applies.
All of these are judgement calls:
- **Circular import (possible Shotgun Surgery/coupling):** `alerts.ts:10` imports `monthKey`/`spendMicros` from
  `ledger.ts`, and `ledger.ts:7` imports `checkAlerts` from `alerts.ts`. It works with ESM hoisting, but it is
  fragile. Move `spendMicros`/`monthKey` into a small `spend.ts`.
- **Type cast that hides a mismatch:** `tx as unknown as Db` (`ledger.ts:54`). Type `spendMicros` against the
  shared query-builder interface instead.
- **Possible Primitive Obsession:** micros, GBP and USD are all plain `number` (`gbpToMicros`, `formatGbp(spent / 1e6)`
  at `alerts.ts:42`). A branded `Micros` type would catch unit slips at compile time.
- **Possible Data Clumps:** `BudgetLimits` (`budget.config.ts:12`) restates `BUDGET` minus one field. Derive it with
  `Omit<typeof BUDGET, "sessionsPerPersonPerDay">`.

## Summary
Spec: 11 findings plus 1 acceptance test gap; the worst is S1 (failed calls settle at 0 and release billed spend).
Standards: 4 judgement-call smells; the worst is the alerts.ts/ledger.ts circular import.
