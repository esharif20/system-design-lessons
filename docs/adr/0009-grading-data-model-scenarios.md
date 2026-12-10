# 0009 Grading data-model scenarios: counts, requirements and the AI reviewer

Status: accepted, 10 December 2026 (owner decision, 9 December 2026)

## Context
Chapter 1's practice runs a design through the queue simulator and checks latency, errors, throughput and cost. Chapter 2 is about data models: documents, tables and graphs, and how relationships are stored. The book gives no latency or throughput figures for it, and a queueing model cannot tell whether a model fits its data. Scoring fit with made-up timings would be arbitrary. What does follow from a data model is the work it causes: how many records a page reads, how many trips to the database it takes, how many copies a rename rewrites, and how deep joins or graph hops go. Code can count that work exactly.

## Decision
- **Two kinds of scenario.** `ScenarioPublic.grading` is `"sim"` (the default; chapter 1 is unchanged) or `"model"`. A simulator scenario needs at least one test case; a model scenario needs a domain, a workload and a data model for every reference solution. The schema checks all of this.
- **The scenario fixes the domain; the learner chooses the model.** The `domain` lists the entities and relationships, with record counts, fan-outs and cardinalities. These are example values of ours, and the page says so. The learner's `DataModel` is made of choices:
  - which stores there are, each relational, document or graph;
  - which store each entity lives in;
  - how each relationship is stored: `embedded` (inside the parent record), `reference` (an id: a foreign key, a document reference or a graph edge) or `copied` (a denormalised copy of the human-meaningful fields).
  
  Fixing the domain means the workload names the same ids for every learner, so every model can be counted. `domainGaps` lists where a submitted model departs from the domain.
- **The workload** is a list of named operations with rates:
  - `read`: one root record, plus the relationships it follows;
  - `update`: change one record's human-meaningful fields everywhere they are kept;
  - `traverse`: follow a self-relationship to a given depth.
- **`countCosts(model, workload)`** (`src/sim/counts.ts`, pure) returns, per operation: records looked up, round trips, records rewritten, join depth and graph hops. The rules follow chapter 2:
  - A relational store joins references in one query. A graph store follows them as hops in one query. A document store, or any reference across two stores, needs a follow-up query from the application.
  - Embedded and copied data costs nothing extra to read forwards.
  - An update rewrites the record plus every copy of it, including shared values embedded many-to-one.
  - A traversal by reference reaches `per^k` records at level k, in one query on a graph or relational store and in one query per level on a document store.
  
  `countSeries` gives one operation's counts across a depth range, or across one entity's record count, for the results chart.
- **Requirements** (`ScenarioHidden.requirements`) are binary checks.
  - A requirement with a `code` check (`op`, `metric`, `max`) is marked by code from the counts (ADR 0005: code grades what code can).
  - The rest go to the Gemini grader in the same call as the rubric, under a `requirement:` prefix. The grader sees the data model as well as the design.
  - Results come back in `GradeResponse.code.model`, each saying whether code or the AI marked it. AI marks are shown as unvalidated.
- **On the whiteboard (GH-42b):**
  - Stores are the database components on the board, each with a kind (relational, document or graph) set in its inspector, stored as `storeKind`. A store's id is the database node's id, so a model and its design always name the same store; the schema checks this for reference solutions.
  - Each domain entity is a card on the board. The card's inspector sets which database keeps it and, for each relationship that starts at it, how that relationship is stored.
  - The storage choice lives on the card, not on an arrow, for two reasons: a self-relationship (a place within a place) has no second card to point at, and an arrow could be left out while the choice must not be.
  - `canvasToModel` (`src/whiteboard/toModel.ts`) builds the `DataModel` beside `canvasToGraph`, with a warning for each choice still missing. A partial model is still counted. `canvasToGraph` ignores cards and arrows to them.
  - The submission sends the model (`SubmitRequest.dataModel`), and `ai_session.data_model` stores it (migration 0005).
- **Results:**
  - The structure grade counts code-marked requirements in place of test cases.
  - The results page shows requirement rows in chapter 1's pass/fail layout, a table of your counts beside each reference's, and the scenario's charts. Reference counts are worked out in the page, because reference models are public once revealed.
  - Every count is labelled as resting on our example sizes.
- **Live counts:** while a learner designs, `LiveCounts` shows their model's counts so far and what is still to choose. References stay hidden until they submit.
- **The AI reviewer** still discusses the design after submission, as in chapter 1. For a model scenario it has no simulator to run; instead a `count_costs` tool gives it the submitted data model and its counts, so its questions rest on the same figures the learner sees.

## Consequences
- The counts are exact for the stated sizes but are not timings. Their value is comparison: the same operation across models, and how it grows with data. The page never presents them as performance.
- The counting rules are a simplification, chosen to follow the book's arguments:
  - Batched follow-up queries count once per relationship.
  - Secondary indexes are assumed wherever a query looks inside records.
  - Write cost is counted in records rewritten, not bytes.
  
  The rules are documented in `src/sim/counts.ts` and pinned by hand-worked tests.
- A scenario author must give every reference solution a full model that matches the domain. The schema rejects one that doesn't.
- Chapter 1 is untouched: `grading` defaults to `"sim"`, and the new fields are optional or default to empty.
