# 0005 Hybrid grading and an evals report

Status: accepted, 9 December 2026

## Context
LLM judges are unreliable on open-ended design work. The best published agreement figure, 85% on QuArch, comes from hardware Q&A with reference answers. Raw agreement also misleads: a judge that always says pass scores 95% when 5% of answers fail. Recruiters rank evals among the most-asked AI engineering skills.

## Decision
- Code grades whatever code can: estimates against tolerance bands, simulator invariants as hard gates, and which facts were asked during clarification.
- The AI grades judgement only, through binary rubric checks that each come with a written critique. The grader is a different model family from the generator, and answer order is randomised.
- Validate the grader on 50 to 100 of my own hand-labelled answers, including enough failing ones (at least 15) for the true-negative rate to mean something, reporting true-positive and true-negative rates plus Cohen's kappa with confidence intervals.
- promptfoo runs in CI on any PR that touches prompts.
- Traces go to Langfuse through OpenTelemetry.
- Agent evals assert the tool name, the arguments and the final state separately.
- `evals/REPORT.md` carries the failure taxonomy, judge rates, retrieval ablations, one regression that CI caught, and the cost of each eval run.

## Consequences
- I have to hand-label answers. That's an hour or two per batch, and it's what makes the scores trustworthy.
- Grades are shown as unvalidated until the first calibration run is done.
