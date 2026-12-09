# GH-9: Budget ledger, caps and alerts

Milestone M1 (chapter 1 slice, core logic). Lane C.

`src/budget/budget.config.ts` (caps from docs/costs.md: £30 a month, £1 a day global, 3 sessions per person per day, alerts at 50/80/100%), price table for Haiku 5.5 and Gemini Flash-Lite (input, output, cache read, cache write per 1M tokens), ledger in integer microdollars: `reserve(userId, worstCaseMicros)` -> reservation or ApiError, `settle(reservationId, usage)` with exact cost from provider usage fields. Reservation is atomic (single SQL statement or transaction) so concurrent calls cannot pass a cap. Owner exempt at 100%. Alerts sent through Resend from the crossing request, once per threshold per month (alert log). Resend is mocked in tests.
Acceptance: 20 concurrent reservations against a cap admit exactly as many as fit; settle releases the difference; each threshold alerts once; owner passes at 100%, others get budget_exhausted.

Verify: `pnpm vitest run src/budget`
