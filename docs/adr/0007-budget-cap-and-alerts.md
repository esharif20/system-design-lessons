# 0007 Budget ledger, caps and email alerts

Status: accepted, 9 December 2026

## Context
Anyone can try the AI features, so spending has to be capped in code and tracked accurately, with alerts that arrive quickly. Provider data is slow or not available to us:
- Anthropic's cost API needs an organisation admin key.
- Google billing data lags by hours.
- Vercel Hobby has no budgets.
- Neon Free has no usage API.

## Decision
- **Ledger:** a table in Postgres.
  - Before each AI call, reserve its estimated cost, and refuse the call if it would cross a cap.
  - After the call, settle the exact cost, worked out from the provider's `usage` fields (including cache tokens) and a price table.
- **Limits:** all set in `src/budget/budget.config.ts`.
  - £30 a month in the worst case.
  - £1 a day globally.
  - 3 sessions per signed-in person per day.
- **Alerts:** email through Resend, sent from the request that crosses 50%, 80% or 100%, so they arrive within seconds. At 100%, AI switches off for everyone but the owner.
- **Hosting check:** a daily cron reads Vercel usage and emails at 80% of any free limit. Neon usage is checked by eye in its console.
- **Provider backstops:** the Anthropic Console spend limit and Google Cloud Billing budget emails.
- **Dashboard:** a public spend page.

## Consequences
- Each call reserves its worst case, worked out from `max_tokens`, before it runs, so concurrent public requests can't push spending past a cap. The owner is exempt at 100%, so the owner's own use can go over. The provider spend limits cap that.
- There's no automatic reconciliation against Anthropic unless an organisation account is set up later.
