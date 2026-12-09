# Cost / usage monitoring APIs: fact-check

All facts fetched 2026-12-09 from official docs. Page "Last updated" dates are given where the page showed one.

## 1. Anthropic

- Admin API: legacy `GET /v1/organizations/usage_report/messages` and `GET /v1/organizations/cost_report` (https://platform.claude.com/docs/en/manage-claude/usage-cost-api, fetched 2026-12-09). Newer beta replacement: `GET /v1/organizations/analytics/usage` and `/analytics/cost`, header `anthropic-beta: analytics-usage-cost-2026-08-24` (https://platform.claude.com/docs/en/manage-claude/usage-cost-analytics-api, fetched 2026-12-09).
- Key type: Admin API key (or OAuth `org:admin`, or personal/service-account key scoped to org). Workspace-scoped keys do not work. "An individual Claude Console account can't create an Admin API key"; it must first set up an Organization in Console settings. Not available on claude.ai Team plan. (same usage-cost-api page)
- Granularity, legacy: usage `1m`/`1h`/`1d` buckets; cost is daily (`1d`) only. Cost is USD, decimal strings in cents. (usage-cost-api page)
- Granularity, analytics: `time_bucket_width` 1m/1h/1d on usage; the cost endpoint also accepts 1m and 1h; `1m` spans max 24h; 31-day max span. (analytics page)
- Lag, legacy: usage appears "within about 30 minutes", can be longer; current UTC bucket is omitted; cost daily, a day appears only after it ends. Lag, analytics: "typically refreshes within 4 hours and can take up to 24 hours"; each response has `data_refreshed_at`. (both pages)
- Per-call usage: Messages API response `usage` has `input_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens` (also in `message_start` when streaming). `total_input = cache_read + cache_creation + input_tokens`. `input_tokens` counts only tokens after the last breakpoint. 5-min cache write = 25% over base input price. (https://platform.claude.com/docs/en/build-with-claude/prompt-caching, fetched 2026-12-09). So exact per-call cost is computable from response plus the price table (output_tokens is the standard usage field; not re-verified on this fetch).
- Spend limits: org monthly spend cap per tier (Start/Build/Scale); set your own lower limit in Console > Spend limits (platform.claude.com/spending/spend-limits). Workspace-level rate limits configurable; workspace spend limit exists but default workspace may not count some usage (Console playground, Managed Agents). (https://platform.claude.com/docs/en/api/rate-limits, fetched 2026-12-09)
- Email alerts on spend: NOT found in the fetched docs. The Spend Limits API page is Enterprise-only and only mentions emails to members on increase-request approve/deny. Unverified; check Console UI.

Verdict A1 (Admin usage/cost API): EXISTS but needs an Anthropic Console Organization Admin key; individual accounts cannot create one. Lag 30 min (legacy usage) to 4-24 h (new).
Verdict A2 (exact per-call cost): YES, from response `usage`; best real-time source.
Verdict A3 (spend limits): YES monthly org limit in Console; email alerts unconfirmed.

## 2. Google Gemini API (paid)

- Billing via Cloud Billing account: yes. Paid tier = link a billing account and prepay >= $5 (Prepay) or Postpay; tiers/caps set at billing-account level; Tier 1 cap $250. Prepay/Postpay plans effective 2026-03-23. (https://ai.google.dev/gemini-api/docs/billing, fetched 2026-12-09)
- Budgets: Cloud Billing budgets send email at thresholds (defaults 50%, 90%, 100% of actual spend; forecast optional) to billing admins/users or Monitoring email channels. Budgets are alerts-only unless a supported spend-cap budget. (https://cloud.google.com/billing/docs/how-to/budgets, fetched 2026-12-09)
- Pub/Sub: budget notifications go to a Pub/Sub topic "multiple times per day" with current status; at-least-once, out of order possible; first notification may take several hours; there is a delay between usage and cost reaching Cloud Billing; costs are estimates. (https://cloud.google.com/billing/docs/how-to/budgets-programmatic-notifications, fetched 2026-12-09)
- generateContent `usageMetadata`: `promptTokenCount`, `candidatesTokenCount`, `cachedContentTokenCount`, `thoughtsTokenCount`, `toolUsePromptTokenCount`, `totalTokenCount` (total = prompt + tool-use + thoughts + candidates). (https://ai.google.dev/api/generate-content, fetched 2026-12-09). Exact delay figure for Cloud Billing: docs say only "several hours" / "a delay"; no number.

Verdict G1: YES Cloud Billing. G2: YES email + Pub/Sub, lag several hours. G3: YES usageMetadata, all four token types.

## 3. Vercel (Hobby)

- CLI: `vercel billing usage` (alias `vercel usage`, v65.11.0+) shows current-period usage and cost per service, `--since/--until`, `--breakdown daily|weekly..`, `--group-by`, `--json`. Roles: Owner, Member, Developer, Security, Billing, Enterprise Viewer. Cost is pre-credit, not the invoice. (https://vercel.com/docs/cli/usage, fetched 2026-12-09)
- REST: `GET https://api.vercel.com/v1/billing/charges?teamId=..&from=..&to=..` FOCUS v1.3 JSONL, 1-day granularity, days at LA midnight. (https://vercel.com/docs/rest-api/reference/endpoints/billing/list-focus-billing-charges, fetched 2026-12-09)
- Hobby-specific availability of the CLI/API: not stated on those pages (no plan restriction listed); not tested. Usage page in dashboard is documented for viewing (https://vercel.com/docs/pricing/manage-and-optimize-usage).
- Spend Management (budgets, notifications, webhook, auto-pause): Pro/Enterprise only; Hobby = "N/A". (https://vercel.com/docs/plans/hobby, https://vercel.com/docs/spend-management, fetched 2026-12-09)
- Hobby over limit: no billing; exceeding limits pauses (503 DEPLOYMENT_PAUSED), usually wait 30 days; paused Hobby team stays paused until action. (https://vercel.com/docs/plans/hobby, https://vercel.com/docs/functions/usage-and-pricing, fetched 2026-12-09). Usage-limit warning emails on Hobby: NOT found in fetched docs; unverified.

Verdict V1: CLI + API exist and are role-gated, not documented as plan-gated (verify on a real Hobby team). V2: Hobby has no budgets/alerts per docs; limit emails unconfirmed; hard pause is the guard.

## 4. Neon

- Consumption API `/consumption_history/v2/projects` and `/branches`: Launch, Scale, Agent, Enterprise only. "Organizations on the Free plan return 403 Forbidden." (https://neon.com/docs/guides/consumption-metrics, updated 2026-11-22, fetched 2026-12-09)
- Free plan: 100 CU-hours/project, autoscale to 2 CU, scale-to-zero after 5 min. (https://neon.com/docs/introduction/plans, updated 2026-12-08)
- Free-plan monitoring: Console only (Billing, Projects, project Overview usage panel). (https://neon.com/docs/introduction/monitor-usage)
- Spending notification emails at 80% and 100% of a user-set threshold: Launch and Scale only. (plans page). Free-plan usage-limit emails: not found.

Verdict N1: NO API on Free. N2: NO configurable alert emails on Free (per docs).

## 5. Alert channels

- Resend free: 100 emails/day, 3,000/month (transactional); daily resets 00:00 UTC; each To/CC/BCC counts; at quota API returns 429 `daily_quota_exceeded`/`monthly_quota_exceeded`, no queue. 3 domains. (https://resend.com/docs/knowledge-base/account-quotas-and-limits, fetched 2026-12-09)
- ntfy.sh public: 250 messages/day per visitor (IP), burst 60 requests then 1 per 5 s, 4,096-byte messages, email-forwarding 5/day, topic name acts as password. Self-host: `ntfy serve`, all limits configurable; iOS instant push needs `upstream-base-url: https://ntfy.sh`. (https://docs.ntfy.sh/publish/#limitations, https://docs.ntfy.sh/config/, fetched 2026-12-09)

Verdict R1: ample for alerts. R2: ntfy.sh fine (250/day), self-host optional.

## Summary

Real-time spend is best computed in-app from Anthropic `usage` and Gemini `usageMetadata` per call. Provider-side data lags (Anthropic 30 min to 24 h, GCP hours). Biggest gaps: no Anthropic Admin key for individual accounts, no Neon Free API, no Vercel Hobby budgets. Unverified: Anthropic Console spend-limit emails, Vercel Hobby limit emails, CLI/API on Hobby.
