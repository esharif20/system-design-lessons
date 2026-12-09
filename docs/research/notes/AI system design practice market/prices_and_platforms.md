# Prices and platform limits for a scale-to-zero learning web app (checked 9 Dec 2026)

All pages fetched live on 2026-12-09. Tags: CONFIRMED / CONTRADICTED / UNVERIFIABLE.

## 1. Anthropic model prices (brief claim 1)

### Takeaway
Brief's Haiku 5.5, Sonnet 5.5 and Batch figures are CONFIRMED. The brief omits cache-write cost (1.25x 5-min, 2x 1-hour) and Haiku 5.5's 5x price step above 100K prompt tokens. Sonnet 5.5 has no long-context surcharge.

### Cited Findings
- CONFIRMED. Haiku 5.5: $0.10 input (prompts up to 100K), $0.50 output, $0.01 cache read per MTok. Fetched 2026-12-09 — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- NEW (omitted by brief). Haiku 5.5 cache writes: $0.125/MTok (5-min), $0.20/MTok (1-hour) — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- NEW. Haiku 5.5 prompts over 100K tokens: $0.50 input, $2.50 output, $0.625 5-min write, $1 1-hour write, $0.05 read. The prompt length counts cache reads and writes; each request is priced separately — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- CONFIRMED. Sonnet 5.5: $2 input, $10 output. Also $2.50 5-min write, $4 1-hour write, $0.10 cache read — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Cache multipliers: 5-min write 1.25x base input, 1-hour write 2x, read 0.1x on most models. A 5-min cache pays off after 1 read, a 1-hour cache after 2 — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Long context: Claude 4.6 and later models, except Haiku 5.5, include the full 1M window at standard price. Only Haiku 5.5 has the over-100K step. Batch and caching discounts apply across the full window — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- CONFIRMED. Batch API gives 50% off input and output. Sonnet 5.5 batch: $1 input, $5 output. Haiku 5.5 batch: $0.05 input, $0.25 output (up to 100K); $0.25 and $1.25 above — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Current lineup on the page: Fable 5.2 ($8/$40), Opus 5.5 ($4/$20), Sonnet 5.5 ($2/$10), Haiku 5.5 ($0.10/$0.50), Mythos 5.2 ($8/$40) — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- US-only inference (`inference_geo`) adds a 1.1x multiplier on all token categories; the default global routing has none — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing)

### Inferences
- A prompt over 100K on Haiku 5.5 costs 5x the input price, so keep interview context well under 100K. At about 12K per turn this is not a risk.

### Gaps
- Minimum cacheable prompt length for Haiku 5.5 not read. A 6K drill prompt may fall below it, so drill caching is unconfirmed.

## 2. Cloudflare Workers, Durable Objects, D1, Hyperdrive (brief claim 2)

### Takeaway
All brief claims CONFIRMED. Free plan has SQLite-backed Durable Objects, D1 and Hyperdrive. Worker CPU time on Free is 10 ms per request, but waiting on `fetch` is not CPU, so an LLM-calling Worker fits. Free allows only 50 subrequests per request.

### Cited Findings
- CONFIRMED. Workers Paid: $5/month minimum per account. It includes Workers, Pages Functions, KV, Hyperdrive and Durable Objects. The brief cites the old URL `/workers/about/pricing`; the live page is [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/).
- Workers Free: 100,000 requests/day, 10 ms CPU per invocation, no duration charge. Paid: 10M requests and 30M CPU-ms per month included, then $0.30 per M requests and $0.02 per M CPU-ms — [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/)
- Limits: CPU time on Free is 10 ms, on Paid default 30 s (max 5 min). Subrequests: 50 per request on Free, 10,000 on Paid. 6 simultaneous outgoing connections. 128 MB memory — [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- "Waiting on network requests (such as fetch() calls, KV reads, or database queries) does not count toward CPU time." Incoming HTTP wall time is unlimited while the client stays connected — [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
- CONFIRMED. Durable Objects are on Free, SQLite backend only. Free limits: 100,000 requests/day, 13,000 GB-s duration/day. Exceeding a limit makes further operations fail. Limits reset at 00:00 UTC. Paid: 1M requests/month plus $0.15 per M, 400,000 GB-s plus $12.50 per M GB-s — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- DO SQLite storage on Free: 5M rows read/day, 100,000 rows written/day, 5 GB total. Paid: 25B reads and 50M writes per month included, $0.20 per GB-month beyond 5 GB. Storage billing started in January 2026 — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- DO duration is wall-clock while active. An object that is idle and can hibernate is not billed for duration. This supports the brief's idle-DO claim — [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- CONFIRMED. D1 on Free: 5M rows read/day, 100,000 rows written/day, 5 GB total, 10 databases. Paid: 25B reads and 50M writes per month included, 5 GB included then $0.75 per GB-month, 100,000 databases — [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)
- CONFIRMED. Hyperdrive is on both plans. Free: 100,000 database queries/day; Paid: unlimited. Pooling and caching are free. Cached queries count the same — [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/)

### Inferences
- A 128 MB Durable Object uses 0.125 GB, so 13,000 GB-s/day is about 104,000 active seconds (about 29 hours) per day across objects. The Free DO duration cap is unlikely to bind.
- The binding Free limits for this app are 100,000 requests/day, and Hyperdrive's 100,000 queries/day if every request hits Neon.
- A reviewer turn that awaits a Claude call is wall time inside a DO (billed GB-s), not Worker CPU. A DO awaiting a streamed reply stays active and is billed for that wall time.

### Gaps
- Per-DO storage and CPU limits on Free not fetched. The DO limits page was not read.

## 3. Neon Free (brief claim 3)

### Takeaway
CONFIRMED with one nuance: 1 GB is a continuous storage cap per project, not a monthly allowance. Cold-start latency is UNVERIFIABLE from the fetched pages.

### Cited Findings
- CONFIRMED. Free: 100 projects, 10 branches per project, 100 CU-hours per project per month, 1 GB storage per project (20 GB total), 5 GB egress per project, up to 2 CU (8 GB RAM). Fetched 2026-12-09, page last updated 2026-12-07 — [Neon Free FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)
- CONFIRMED. Scale to zero after 5 minutes of inactivity, cannot be disabled — [Neon Free FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)
- 100 CU-hours covers a 0.25 CU compute for about 400 hours per project per month — [Neon Free FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)
- Compute (CU-hours) and egress reset monthly. Storage, branches and projects are continuous limits. A suspended compute uses no CU-hours, but its data counts against the 1 GB cap — [Neon Free FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)
- pgvector is listed among extensions "included in every Neon project, on every plan" — [Neon pricing](https://neon.com/pricing)
- Paid storage: $0.35 per GB-month — [Neon Free FAQ](https://neon.com/faqs/free-plan-limits-and-quotas)

### Inferences
- With scale-to-zero, a first request after 5 idle minutes pays a wake-up delay. That fits a Hyperdrive-fronted design, but the delay is not measured here.

### Gaps
- Cold-start latency: UNVERIFIABLE. Neither fetched Neon page states a figure. The Neon docs page on the topic was not fetched.

## 4. Exchange rate (brief claim 4)

### Takeaway
CONTRADICTED, mildly. The current rate is about £1 = $1.305, not $1.33.

### Cited Findings
- ECB reference rates for 2026-12-09: EUR/USD 1.0880, EUR/GBP 0.83390 — [ECB daily XML](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml)

### Inferences
- Cross rate: 1.0880 / 0.83390 = 1.3047 USD per GBP, so $1 = £0.766. The brief's $1.33 understates the cost of USD spend by about 1.9%.
- The brief cites Wise; Wise was not fetched. The ECB rate is a reference mid-market rate, so card or bank spreads will make it slightly worse.

### Gaps
- Wise live rate not checked.

## 5. Canvas licences (brief claim 5)

### Takeaway
tldraw needs a licence key in production. Hobby is free but discretionary, non-commercial and requires the watermark. Commercial pricing is not published. Excalidraw and React Flow are both MIT.

### Cited Findings
- tldraw: the default licence permits use only in development. Production needs a trial, commercial or hobby licence key, checked on the client — [tldraw licence](https://tldraw.dev/community/license)
- Trial: free 100 days, one per commercial unit, and the SDK collects usage information — [tldraw licence](https://tldraw.dev/community/license)
- Hobby: for non-commercial projects, discretionary, and the "made with tldraw" watermark must be shown — [tldraw licence](https://tldraw.dev/community/license)
- Commercial: sales-led, "value-based pricing", annual. Startup discounts for new companies. No price is published — [tldraw pricing](https://tldraw.dev/pricing), [tldraw licence](https://tldraw.dev/community/license)
- Excalidraw: MIT licence, copyright 2020 Excalidraw — [LICENSE](https://raw.githubusercontent.com/excalidraw/excalidraw/master/LICENSE)
- React Flow (xyflow): MIT licence, copyright 2019-2025 webkid GmbH — [LICENSE](https://raw.githubusercontent.com/xyflow/xyflow/main/LICENSE)

### Inferences
- A public portfolio deploy with no revenue might qualify for a hobby licence, but that is discretionary and needs the watermark. If the app is monetised, a commercial licence is needed at an unpublished price.
- Excalidraw (freeform sketching) plus React Flow (typed node-and-edge components) carry no licence cost or key.

### Gaps
- tldraw commercial price: UNVERIFIABLE, as it is quoted on request.
- Whether a free portfolio project counts as "non-commercial" for tldraw is a judgement the tldraw team makes.

## 6. Cost recompute (prices from section 1; USD; FX 1.3047 USD per GBP)

### Takeaway
Brief's interview figures are CONFIRMED: Haiku about $0.08 and Sonnet about $0.42. They hold only if uncached tokens are billed as plain input. The drill estimate of $0.005 is about 2x high. The 12-book ingest is CONTRADICTED: with the stated token counts it is about £6.44, not £5.40.

### Cited Findings
- Prices are those cited in sections 1 and 4 — [Pricing](https://platform.claude.com/docs/en/about-claude/pricing), [ECB](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml)

### Inferences
Assumptions: 25 turns x 12,000 = 300,000 context tokens. 60% = 180,000 are cache reads. 40% = 120,000 are new tokens each turn, shown two ways: (P) plain input, (W) written to the 5-min cache. 300 output tokens per turn = 7,500 output. Cache writes are not shown for the Sonnet grading pass (a single call).

**(a) Interview, Haiku reviewer**
- Cache reads: 180,000 x $0.01/M = $0.00180
- New tokens (P): 120,000 x $0.10/M = $0.01200. (W): 120,000 x $0.125/M = $0.01500
- Output: 7,500 x $0.50/M = $0.00375
- Reviewer subtotal: P $0.01755, W $0.02055
- Sonnet grade: 20,000 x $2/M = $0.04; 2,000 x $10/M = $0.02; total $0.06
- Interview total: P $0.0776, W $0.0806, about $0.08 (£0.06). With 1-hour writes ($0.20/M): reviewer $0.02955, total $0.0896.
- Brief $0.08: CONFIRMED.

**(b) Interview, Sonnet reviewer**
- Cache reads: 180,000 x $0.10/M = $0.018
- New tokens (P): 120,000 x $2/M = $0.24. (W): 120,000 x $2.50/M = $0.30
- Output: 7,500 x $10/M = $0.075
- Reviewer subtotal: P $0.333, W $0.393
- Plus grade $0.06: total P $0.393, W $0.453 (£0.30 to £0.35). With 1-hour writes ($4/M): $0.633.
- Brief $0.42 matches P with 400 output tokens ($0.358 + $0.06 = $0.418). With cache writes at 300 output tokens it is $0.45, about 8% higher. CONFIRMED within that range.
- Sonnet vs Haiku reviewer ratio is about 5.0x to 5.6x.

**(c) Drill: 5 Haiku turns x 6,000 = 30,000 tokens. Same 60% cached and 300 output assumed**
- Reads: 18,000 x $0.01/M = $0.00018
- New (P): 12,000 x $0.10/M = $0.0012. (W): $0.0015
- Output: 1,500 x $0.50/M = $0.00075
- Total: P $0.00213, W $0.00243 (about £0.0017 to £0.0019). With no caching at all: 30,000 x $0.10/M + $0.00075 = $0.00375.
- Brief $0.005: CONTRADICTED, high by about 1.5x to 2.3x. It is a safe upper bound, not an accurate figure.

**(d) Book ingest, Sonnet 5.5 Batch ($1 in, $5 out)**
- Input: 400,000 x $1/M = $0.40
- Output: 60,000 x $5/M = $0.30
- Per book: $0.70 (£0.54). 12 books: $8.40 = $8.40 / 1.3047 = £6.44.
- Brief £5.40: CONTRADICTED by the stated token counts (about 19% low). £5.40 x 1.33 = $7.18, or $0.60 per book. That matches about 300K in, 60K out ($0.30 + $0.30), the token count in the doc's own assumptions, not the 400K here. Using 300K input gives £5.52 for 12 books.
- Using batch pricing without the 50% discount would double it, so check that the batch flag is set.

**Monthly "you alone" check (doc scenario: 12 interviews, 20 drills):** 12 x $0.081 (Haiku W) + 20 x $0.0024 = $1.02 (£0.78). That matches the doc's £0.78 AI figure.

### Gaps
- The 60% cache-hit rate and the write share are assumptions from the brief, not measured. Real `usage` fields from the API should replace them in week one.
- 1-hour vs 5-min TTL choice not modelled for a 45-minute interview with long pauses. A 5-min cache expires if the user thinks for over 5 minutes.

## 7. Private research doc (Claude Docs, read via the Docs connector)

### Takeaway
Readable. It is a Claude Doc with tabs "Tab 1" (not read), "Build plan and costs" and "DDIA chapter map". It adds beyond the brief mainly its stated assumptions, architecture and cap design; some of its numbers differ from this task's.

### Cited Findings
- Doc: [Claude Doc](https://claude.ai/artifact/Mx4gj5FT1xKBd2Hg79goVw), read 2026-12-09, "Build plan and costs" and "DDIA chapter map" tabs. The "Tab 1" tab content was not read.
- Doc's cost assumptions differ from this task's: reviewer turns use 400 output tokens (here 300). A drill is 8 Haiku turns plus a Haiku grade (here 5 turns). Book ingest is about 300,000 tokens per book (here 400K in, 60K out). It uses £1 = $1.33 (Wise).
- Doc's scenarios: you alone about £1.80/month; 25 users £4.50 to £8.25; 100 users about £18.70, over a £12 cap. The £3.76 Workers Paid figure is $5 / 1.33. At $1.305 it is £3.83.
- Doc's architecture: browser-side simulator; one Worker plus a Durable Object per session; a budget-keeper DO as ledger; Neon with pgvector through Hyperdrive; Haiku 5.5 reviewer, Sonnet 5.5 grader, Batch for books. All are consistent with the platform limits confirmed above.
- Doc's cap design: £7 AI allowance; degrade at 70% (grading to Haiku) and 90% (pause interviews for free users); per-user limits; bring-your-own-key; a $10 Claude Console workspace spend limit as backstop. The Console spend-limit feature was not verified here.
- Doc's DDIA map targets the 2017 first edition and gives 12 chapters with classic and AI-native scenarios. No cost or platform figures in that tab.

### Inferences
- The doc's estimates omit cache writes (its price list names only cache read), so its per-interview numbers sit at the P figures above.
- The doc's 100-user "AI calls" figure (£13.93) is unverified against the recompute here.

### Gaps
- "Tab 1" not read. Anthropic Console workspace spend limit not checked against a primary page.
