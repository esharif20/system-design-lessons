# Learning-science and LLM-grading claim verification (fetched 2026-12-09)

## Claim 1: PNAS field study (GPT Base vs GPT Tutor, Turkish high school maths)

### Takeaway
CONFIRMED on all numbers, with one correction: the guarded tutor did NOT improve exam scores, it only avoided the drop (exam about equal to control). Peer-reviewed in PNAS 2025.

### Cited Findings
- CONFIRMED: ~1,000 Turkish high school maths students; 3 arms (GPT Base, GPT Tutor with hints/teacher input, control with textbook/notes). Practice: Base +48% vs control; exam with AI removed: Base -17% vs control. Tutor practice +127%, exam "about the same" as control. — [Wharton](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/) (fetched 2026-12-09)
- CONFIRMED: paper is Bastani, Bastani, Sungu, Ge, Kabakci, Mariman, "Generative AI without guardrails can harm learning: Evidence from high school mathematics", PNAS vol 122 issue 26 (2025). — [search-result summary of PNAS/RePEc listing](https://econpapers.repec.org/RePEc:nas:journl:v:122:y:2025:p:e2422633122); [SSRN](https://papers.ssrn.com/abstract=4895486) (I did not read the PNAS full text; numbers rest on Wharton write-up plus search summary)
- Mechanism: most Base users simply asked for the answer; authors call the Tutor prompt "fairly simple prompt engineering" and say long-term effects need more work. — [PsyPost summary via search](https://www.psypost.org/unrestricted-generative-ai-harms-high-school-math-learning-by-acting-as-a-crutch/) (secondary)

### Inferences
- Guardrails protect against harm; they are not shown to produce learning gains. A platform claiming "tutor improves learning" cannot cite this study for that.
- Design: gate answer reveal, use hints, measure on an unaided retest, not on in-session score (practice score is a misleading metric: +127% practice, 0% exam).

### Gaps
- Exact sessions count, school count, effect sizes and CIs not verified (no full-text read). Maths with a fixed curriculum; transfer to open-ended system design unknown.

## Claim 2: Chess study (on-demand vs automatic help)

### Takeaway
CONFIRMED (30% vs 64%). Underlying paper: Poulidis, Bastani, Bastani, "Self-Regulated AI Use Hinders Long-Term Learning" (SSRN 5604932). Still a working paper per sources found.

### Cited Findings
- CONFIRMED: 3-month study, 200+ chess club students randomised to system-regulated (automatic tips at strategic moments) vs self-regulated (on-demand); on-demand got less than half the gain: 30% vs 64%. — [Wharton](https://knowledge.wharton.upenn.edu/?p=39950) (fetched 2026-12-09); paper: [SSRN 10.2139/ssrn.5604932](https://dx.doi.org/10.2139/ssrn.5604932)
- Over-reliance affected beginners and advanced players alike; higher intrinsic motivation reduced but did not remove over-reliance; users kept asking for answers every few moves despite knowing it hurt. — [Wharton](https://knowledge.wharton.upenn.edu/?p=39950); [search summary](https://mirjamglessmer.com/2026/03/07/currently-reading-poulidis-et-al-2025-on-how-self-regulated-ai-use-hinders-long-term-learning/) (secondary blog)
- Authors chose chess because the environment is stable, unlike changing LLMs. — Wharton above.

### Inferences
- "30% vs 64%" is performance gain; check the metric (I could not read the paper) before quoting as "learning". Chess is a narrow sequential-decision domain; the AI was a purpose-built tutor.
- Design: system-triggered scaffolds beat user-requested ones; if hints are on-demand, add friction (attempt-first, limited budget).

### Gaps
- Peer-review status, SEs, and exact outcome measure unverified.

## Claim 3: Retrieval practice and spacing

### Takeaway
CONFIRMED, with wording care: 57% of 49 effect sizes were medium/large (so 43% were small/null), classroom studies, n = 5,374. Spacing meta-analysis g = 0.74 vs massed; expanding vs uniform schedules do not differ.

### Cited Findings
- CONFIRMED: Agarwal, Nunes, Blunt, "Retrieval Practice Consistently Benefits Student Learning...", Educ Psychol Rev 33:1409-1453 (2021). Screened ~2000 abstracts, coded 50 experiments, 49 effect sizes, total n = 5374; 57% medium or large; only 6% of experiments in non-WEIRD countries. — [Springer](https://link.springer.com/10.1007/s10648-021-09595-9) (fetched 2026-12-09; authors from my memory of the paper, not shown in fetched abstract)
- CONFIRMED with number: Latimier, Peyre, Ramus meta-analysis (Educ Psychol Rev 33:959-987), 29 studies; spaced vs massed retrieval g = 0.74 (39 effect sizes); expanding vs uniform spacing g = 0.034 (n.s.); more retrieval exposures favour expanding. — [Springer](https://link.springer.com/10.1007/s10648-020-09572-8) (fetched 2026-12-09; author names from memory)
- Cepeda et al. 2008 (n>1,350): optimal gap rises with test delay but shrinks as a share of it; ~20-40% of a 1-week delay, ~5-10% of a 1-year delay. — [PubMed](https://pubmed.ncbi.nlm.nih.gov/19076480/) via search summary (page itself blocked)

### Inferences
- Mostly facts/vocabulary recall; evidence for retrieving design reasoning is indirect.

### Gaps
- "Spacing adds more" is supported by g=0.74 vs massed, but the 2020 meta-analysis is mostly lab; no system-design-specific evidence.

## Claim 4: QuArch judge agreement

### Takeaway
CONFIRMED numerically but context matters: QuArch is a COMPUTER architecture (hardware) benchmark, graded as correct/incorrect free-response answers against a reference, not open-ended design.

### Cited Findings
- CONFIRMED: "LLM judgments agree with human experts at a rate of 85.48%, comparable to human-human grading agreement of 90.75%"; based on 100 sampled QAs x 10 models, 11 domain experts; confusion matrix 453/47/51/374 (=1,000 judgments). — [QuArch arXiv v3 HTML](https://arxiv.org/html/2510.22087v3) (fetched 2026-12-09; abstract [arXiv](https://arxiv.org/abs/2510.22087))
- Self-preference varied by judge: Claude-3.7-Sonnet-Thinking self-judge false-positive rate 6.7% (3/45), Gemini-2.5-Pro 28.6% (8/28). Two Claude judgments matched 89.0% across 65,659 responses. — same source.
- Raw agreement, not Cohen's kappa (I saw no kappa); binary grading with partial credit rounded down to incorrect.

### Inferences
- Raw agreement ~85% on binary correctness against a gold answer is an optimistic ceiling for open-ended design critique with no single right answer. 5-point gap to humans, and a 28.6% self-preference rate for one judge, argue for judge-model diversity.

### Gaps
- Not a software-system-design grader; small sample (100 questions).

## Claim 5: SAKE and ArchEval

### Takeaway
Both papers exist; SAKE's claim is CONFIRMED but narrow (software architecture KNOWLEDGE, MCQ). ArchEval is a hardware computer-architecture agent benchmark; "judge the process" is only PARTLY supported (trajectory logs), and is not a software design pedagogy argument.

### Cited Findings
- SAKE (arXiv 2606.29520, submitted 28 Jun 2026; Santilli, Daghero, Moghaddam, Univ. Southern Denmark): 2,154 expert-curated 4-option MCQs, 8 categories, 11 models. Gap analysis states "no dedicated benchmark exists for evaluating their performance on software architectural knowledge". — [arXiv](https://arxiv.org/abs/2606.29520), [HTML](https://arxiv.org/html/2606.29520v1) (fetched 2026-12-09). Caveat: a self-asserted novelty claim; MCQ recall, not design reasoning.
- ArchEval v0.5 (arXiv 2607.03601, v1 3 Jul 2026, v2 28 Nov 2026; Harvard et al.): 20 computer-architecture challenges, 8 simulators; records full trajectory; "trajectory logs expose shortcut behavior that final performance alone would hide"; in one case the written design (Gshare) mismatched the submitted code (tournament predictor). — [arXiv](https://arxiv.org/abs/2607.03601), [HTML](https://arxiv.org/html/2607.03601v2) (fetched 2026-12-09)

### Inferences
- Use as analogy only: process grading catches mismatch between stated design and artifact, which supports grading the reasoning trace in a platform. Do not cite as software-design evidence.

### Gaps
- Neither paper is peer-reviewed as of fetch (arXiv preprints). I did not search whether other software-architecture benchmarks exist; SAKE's "none" claim is unverified independently.

## Claim 6: Spot checks (directional)

### Takeaway
Job-post stats: PARTLY CONFIRMED (56% evals, 50% agents; LLMs 63% not found; "logicstack.org" not found). Meta round: CONFIRMED by secondary sources only. Agentic system design with mid-round changes: directionally supported, no authoritative source.

### Cited Findings
- KDnuggets (29 Oct 2026) cites "a 2026 analysis of 390 AI engineer postings: 56% AI evaluation, 50% AI agents, 26% RAG". No LLMs 63% and no logicstack attribution. — [KDnuggets](https://www.kdnuggets.com/the-ai-skills-that-actually-show-up-in-job-postings-right-now) (fetched 2026-12-09). Different datasets: LLMs 66% in 3,449 postings (InterviewStack via [DEV](https://dev.to/gnana_6392e836fd500a957dc/ai-engineer-skills-companies-want-in-2026-3449-posting-analysis-5f9l)); Heavybit 31 postings: agents 71%, evals 61% ([Heavybit](https://www.heavybit.com/library/article/so-you-want-to-be-an-ai-engineer)). Figures vary widely by sample, so treat as directional.
- Meta: 60-minute CoderPad session with AI assistant replacing one onsite coding round; pilot from Oct 2025; no Meta primary source found. — [interviewing.io](https://interviewing.io/blog/how-to-use-ai-in-meta-s-ai-assisted-coding-interview-with-real-prompts-and-examples), [Hello Interview](https://images.hellointerview.com/blog/meta-ai-enabled-coding) (prep sites)
- Agentic system design round with interviewer-injected requirement changes described for Google FDE loop; "details typical, not guaranteed". — [Educative](https://www.educative.io/courses/google-forward-deployed-engineer-interview/xlvGOX7Lwrq); [Design Gurus](https://www.designgurus.io/answers/detail/showcasing-adaptability-to-changing-problem-requirements-mid-interview) (prep content, no scoring/frequency data)

### Gaps
- Original logicstack.org source and the 63% LLM figure unverified.

## (a) LLM-as-judge reliability for open-ended grading

### Takeaway
Judges can match human-human agreement on preference tasks, but agreement is weaker and rubric-dependent for analytic/essay scoring; known biases need mitigation, and nothing validated is specific to system design.

### Cited Findings
- GPT-4 judges reached >80% agreement with human preferences, same as human-human; paper names position, verbosity and self-enhancement bias and limited reasoning. — [Zheng et al., MT-Bench](https://arxiv.org/abs/2306.05685) (fetched 2026-12-09)
- Position bias: swap order and average is the common mitigation; models differ in which position they favour; verbosity/self-enhancement may partly be position bias driven by quality gaps. — [Judging the Judges](https://arxiv.org/html/2406.07791v1); [Justice or Prejudice? (12 biases)](https://arxiv.org/pdf/2410.02736); self-preference: [Panickssery et al.](https://arxiv.org/pdf/2410.21819) (all via search summaries, not read in full)
- Essay grading: holistic QWK about 0.6 for open-weight models but poor on analytic multi-trait scoring; other studies QWK 0.30-0.46; checklist-style rubric items agreed better than evaluative items; repeated-run agreement used as a confidence proxy for human deferral. — [arXiv 2603.23714](https://arxiv.org/pdf/2603.23714), [arXiv 2604.00259](https://arxiv.org/pdf/2604.00259), [arXiv 2505.04645](https://arxiv.org/html/2505.04645v1) (search summaries; preprints)

### Inferences
- Practical stack: decompose into binary/checklist rubric items; randomise order and use a different-family judge than the answer generator; calibrate against a held-out set of expert-labelled answers using Cohen's kappa or QWK (not raw agreement); route low-confidence or inconsistent grades to humans; length-control.

### Gaps
- No kappa threshold consensus; no study of LLM grading of system-design answers found.

## (b) Hint penalties, productive failure, desirable difficulties

### Takeaway
Struggle-first designs have moderate evidence; hint-penalty evidence is thin and mixed.

### Cited Findings
- Productive failure meta-analysis: 53 studies, 166 comparisons, problem-solving-first beats instruction-first g = 0.36 (95% CI 0.20-0.51); high-fidelity PF g about 0.37-0.58; but effects favoured instruction-first for grades 2-5 and domain-general skills. — [Sinha and Kapur 2021, via search summary](https://ouci.dntb.gov.ua/works/4KnMgZq7) (not read in full)
- Unproductive hint use is consistently negatively linked to learning in ITS; K-12 ITS meta-analysis says design should encourage productive help-seeking. — [An et al. LAK 2026](https://www.cs.cmu.edu/afs/cs.cmu.edu/Web/People/bmclaren/pubs/AnEtAl-RevisitingTheHintButton-LAK2026.pdf); [arXiv 2511.04997](https://arxiv.org/pdf/2511.04997)
- Small study: hints on demand beat computer-controlled hints (gain 0.137 vs 0.04) — contradicts the chess finding; [Razzaq and Heffernan](https://web.cs.wpi.edu/~nth/pubs_and_grants/papers/2010/ITS/Razzaq%20Hints%20Is%20It%20Better%20to%20Give%20or%20Wait.pdf).
- Spaced retrieval is itself a "desirable difficulty" per the spacing meta-analysis abstract. — [Springer](https://link.springer.com/10.1007/s10648-020-09572-8)

### Inferences
- Penalties risk help avoidance; prefer attempt-first gating plus tiered hints, with score credit tied to unaided retest rather than punishing hints.

### Gaps
- No meta-analysis isolating hint penalties found. Bjork desirable-difficulties primary not fetched.

## (c) Spaced retests at ~3 and ~10 days

### Takeaway
Reasonable but not evidence-derived: no source specifies 3/10 days. It fits the general finding (Inference only).

### Cited Findings
- Optimal gap is ~20-40% of a 1-week retention delay and 5-10% of a 1-year delay. — [Cepeda 2008](https://pubmed.ncbi.nlm.nih.gov/19076480/)
- Expanding vs uniform spacing: no significant difference (g = 0.034). — [Springer](https://link.springer.com/10.1007/s10648-020-09572-8)

### Inferences
- 1st retest at ~3 days and 2nd at ~10 days sit near 10-40% of a ~30-day horizon; schedule exact timing matters less than having multiple spaced, unaided retrievals. Make intervals configurable and test empirically with own retention data.

### Gaps
- No direct evidence on 3/10; materials in studies are mostly facts, not design reasoning.
