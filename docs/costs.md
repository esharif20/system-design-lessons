# Running costs

Prices were checked on 9 December 2026. Exchange rate: £1 = $1.305 (ECB). Each new service or model call gets a line here before it ships.

## Fixed

| Service | Plan | Monthly | Notes |
|---|---|---|---|
| Vercel | Hobby | £0 | Production at https://systemdesignlessons.vercel.app (GH-39). Personal, non-commercial use only. Pauses at its limits instead of billing. The terms allow AI training on deployed content. 1M invocations, 4 CPU-hours and 100 GB transfer included. |
| Neon Postgres | Free | £0 | Holds the app's tables and the book index (one book is well under the 1 GB). 100 CU-hours a month, 1 GB storage, scales to zero after 5 minutes idle. pgvector is included. No usage API on Free. |
| Gemini API | Paid Tier 1 | £0 (a $5 one-off prepay) | Paid tier, so prompts are not used for training. The key lives in the Wavelength Google Cloud project (project limit reached), so Google billing alerts cover both apps; this app's ledger tracks its own share. |
| Resend | Free | £0 | 100 emails a day, 3,000 a month. Used only for alerts. |
| Langfuse | Hosted free | £0 | Free-tier limits not yet checked. |
| GitHub Actions | Free | £0 | Free for a public repo. |

## Variable, per use

| Call | Model | Estimate | Basis |
|---|---|---|---|
| Reviewer turns, one session | Claude Haiku 5.5 | about $0.02 | 25 turns, about 12K context, 60% cached, 300 output tokens each, at $0.10 in, $0.50 out, $0.01 cache read, $0.125 cache write per 1M; a request over 100,000 prompt tokens is billed at 5 times those rates ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing), 9 December 2026) |
| Reasoning grade, one session | Gemini Flash-Lite | about $0.008 | 20K in, 2K out at $0.25/$1.50 per 1M |
| Clarifying-question answers | Claude Haiku 5.5 | under $0.002 | Short prompts against the fact sheet |
| **One full AI session** | | **about $0.03 (2p)** | To be replaced by measured `usage` data in week one |
| Practice tutor, one hint (GH-67) | Claude Haiku 5.5 | about 0.02p measured | 0.015p to 0.021p a hint over three persona runs (evals/TUTOR.md, 10 December 2026), retries included, from the ledger at the prices above. A hint is about 1K tokens in and 300 out, two-thirds of it thinking. Rung 5 (the reveal) makes no model call. At most 6 hints an attempt, so at most about 0.15p |
| Practice tutor, one explain-back (GH-67) | Claude Haiku 5.5 | about 0.03p measured | 0.022p to 0.028p over the same runs. At most 3 an attempt |
| Drawing labels, one reading (GH-99) | Claude Haiku 5.5 | about 0.03p ($0.00036) measured | One call with five labels on 11 December 2026: 823 tokens in, 544 out (317 of them thinking), at the prices above (`src/whiteboard/labels/measure.ts`). Only labels the dictionary cannot place are sent, each once: answers are cached per label in the browser. At most 30 calls a person a day (owner exempt), so at most about 1p a person a day |
| Ask the book, one question | Haiku plus embedding | about $0.002 | 5 to 10 retrieved chunks |
| Book indexing with `--context`, one book | gemini-embedding-2 batch, plus Haiku for context sentences | about $0.25 | 300K tokens at $0.10 per 1M, plus about $0.20 of context sentences (estimate). Context sentences are off by default now; the default run is the re-ingest row below |
| Neon re-ingest, one book (GH-39) | gemini-embedding-2 batch | about 4p ($0.05) upper | No context sentences now (ADR 0006 amendment), so embeddings only: about 1.5M characters of text, at most 500K tokens at the estimator's 3 characters a token, at $0.10 per 1M. Run with `--max-gbp 0.2` |
| CI citation check, one run | Claude Haiku judge plus online query embeddings | 0p to 20p | The verdict cache means only changed claims are judged; chapter 1 from an empty cache is at most about 20p (118 claims, 3 votes each). Capped by `--max-gbp 0.2`, and recorded in the ledger against the monthly cap |
| Progress sync (GH-63), per visit | Neon only, no model | £0 | Signed out: no database use. Signed in: one read of mastery on /practice, and one write per five attempts or on leaving the page, so a visit wakes Neon at most a few times; each write is under 10 small statements |
| Chapter content build | Claude Code subscription | £0 API | Written in Claude Code sessions, not through the API |

## Caps

These are set in `src/budget/budget.config.ts`. Change a number and push, and it redeploys.

| Limit | Value |
|---|---|
| Monthly worst case (owner, 10 Dec 2026: £6 for the whole site, lowered from £7) | £6 |
| Global daily AI spend | £0.50 |
| AI sessions per signed-in person | 3 a day |
| Alert thresholds (email) | 50%, 80% and 100% of the monthly budget |
| At 100% | AI features switch off for everyone except the owner |
| Who may use AI (`AI_ACCESS`) | Owner only for the first deploy, then everyone signed in |
| Reviewer turns per session | 25 |
| Simulations and fact lookups per reviewer reply | 3 and 2 |
| Provider backstops | Anthropic Console monthly spend limit, plus Google Cloud Billing budget emails (these lag by hours) |

## Expected spend

| Use | Month |
|---|---|
| Me alone: 30 sessions, 100 Ask the book questions, 2 books indexed | about $1.60 (£1.25) |
| Me plus 30 visitors × 3 sessions | about $4.30 (£3.30) |
| Worst case, held by the caps | £6 |

## Neon checker (Antigravity CLI, Gemini 4 Neon)

Runs on the owner's Google AI Pro subscription quota, not the Gemini API key: £0 extra. One full site
check (4 pages, 2 widths, 18 findings, 9 Dec 2026) used 1% of the weekly and 5% of the five-hour quota.
Used once per milestone batch and for redesign critiques only.

## RAG over the books (M4, owner approved 9 Dec 2026)

| Item | Cost | When |
|---|---|---|
| Embeddings, gemini-embedding-2 batch, all of DDIA (about 300K tokens) | about 3p | once per book |
| Context sentences, Claude Haiku 5.5 with the chapter cached | about £1-3 per book, capped by `--max-gbp` | once per book |
| Storage, Neon pgvector (about 12 MB per book) | £0 inside the free tier | monthly |
| Gemini File Search baseline index (eval only) | about 80p | once |
| Ask the book answers (owner only) | about 1p each, through the ledger | per question |
| Citation check in CI (Haiku judge) | about 5-10p per full run | per run on content changes |

## Scaling and the £6 ceiling (owner, 10 December 2026)
- Vercel Hobby functions scale out per request and to zero when idle; Hobby pauses at its limits instead of billing. Region lhr1 (London).
- Neon Free (London, eu-west-2) suspends compute when idle and autoscales it within the free plan's limits; it stops at its limits instead of billing.
- So hosting is £0 and every penny of the £6 is AI spend, held by the ledger caps above (monthly £6, daily £0.50). Provider-side spend limits in the Anthropic and Google consoles are a second guard.
- One-off: the Neon book index, 1.8p (10 December 2026).

## Deployments

Only the `production` branch deploys (`git.deploymentEnabled.main: false` in vercel.json, 11 Dec 2026). Preview builds of main had used up the free daily deployment limit and blocked a release. No cost change.
