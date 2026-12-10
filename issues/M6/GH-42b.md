# GH-42b Whiteboard: draw a data model (stores, entities, relationships)

Lane h, after GH-42 and before GH-43. ADR 0009 sets out the design. Files: src/scenario/board.ts, src/whiteboard/{toGraph,palette,types}.ts, and new data-model files. Lane p owns BoardScreen/Whiteboard/Palette/componentMeta.tsx and src/whiteboard/kit.ts (GH-45), so changes there go through the Lead.

- **Entities on the board.** For a scenario with `grading: "model"`, the board offers the domain's entities as cards the learner places inside store components. Each store carries a kind: relational, document or graph. Placing an entity sets its store.
- **Relationships on the board.** The domain's relationships appear as arrows between entity cards. Each arrow carries a storage choice, embedded, reference or copied, picked in the inspector. Embedding across stores is refused, with a message.
- **Building the model.** A pure `boardToModel(elements, domain)` (beside `boardToGraph`) returns the `DataModel`, plus warnings: an entity not placed in a store, a relationship with no storage. Round trip: model to elements to model.
- **Submitting it.** Submit sends `dataModel` (SubmitRequest). The results page passes the scenario and the submitted model to EndScreen, so references and charts show (wiring in BoardScreen goes through lane p).
- **While designing.** Optional, if cheap: a live counts panel, using `countCosts`, so the learner sees counts as they change the model.

Acceptance: boardToModel unit tests, including the round trip and warnings; a model scenario can be drawn, submitted and graded end to end with the mock grader; chapter 1 board unchanged.
Verify: `pnpm vitest run src/scenario src/whiteboard`
