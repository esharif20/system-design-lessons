# 0002 Claude Haiku reviews, Gemini Flash-Lite grades

Status: accepted, 9 December 2026

## Context
The live reviewer needs to be cheap and quick. A grader that comes from the same model family as the generator tends to favour its own output: research reports self-preference of 10 to 25%. My ChatGPT, Claude and Gemini subscriptions give no API access.

## Decision
- Claude Haiku 5.5 is the reviewer agent and answers the clarifying questions.
- Gemini Flash-Lite, on the paid tier, grades reasoning against the rubric.
- Both are called through the Vercel AI SDK, so a provider can be swapped in one place.
- No free tiers that train on prompts. Gemini's free tier allows human review and training, so we use paid Tier 1 with a $5 prepay.

## Consequences
- Two API keys and two bills, each with a spend limit (ADR 0007).
- Grading across model families is part of the evals story (ADR 0005).
- Sonnet as reviewer would cost about 5 times as much, so it stays out unless evals show Haiku falling short.
