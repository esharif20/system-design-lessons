# UI: agreed with the owner

Being agreed in question rounds, 9 December 2026. Research behind it: `.tsf/research/ui-references.md`
and `.tsf/research/ui-skills.md`. The UI lane builds from this file.

## Agreed

- **Base direction:** devmaxx's blueprint paper (cool white, fine graph-paper grid, square 1px boxes,
  one blue accent `#004add`) with designed-to-scale's lesson layout for the explainer (chapter tree,
  diagram stage, step panel). Some parts of the other references are wanted too (round 2 names them).
- **Type:** Linear-style. Inter for text (16px body, line-height 1.5, headings 500/600 with tight
  tracking, about -2% at display sizes), JetBrains Mono for every number and unit.
- **Theme:** light only for chapter 1. Dark comes later.
- **Motion:** rich. Use React Bits components (MIT plus Commons Clause, copied in, not a dependency)
  for real effects, not decoration on every element. Respect `prefers-reduced-motion`.
- **Skills for the UI lane:** frontend group, motion group, better-typography, better-motion;
  jury to score the result.

- **Site structure:** a general homepage (NeetCode-style) that opens into each book; each book page
  lists its chapters.
- **Book page:** chapters in a React Bits `MagicBento` grid (spotlight and border glow on hover),
  chapter 1 as the large tile, 2 to 12 dimmed as "coming"; subtle `DotGrid` background reacting to
  the cursor (this page only); `SplitText` entrance on the book title, `DecryptedText` on a coming
  chapter's title when hovered; stats strip in the header (stars, scenarios done, chapters live)
  with `CountUp` mono numbers.
- **Chapter explainer:** designed-to-scale's three columns (chapter sections, diagram stage, step
  panel with a key-idea callout). You move by clicking numbered steps (arrow keys too); the diagram,
  numbers and prose follow the step. Sliders on the diagram are for play within a step.
  - Diagrams run on the real simulator (`src/sim`), so explainer numbers match the scenarios.
    Animations (requests flowing, a histogram filling) replay a finished run: the engine returns
    results, not a live trace, so no contract change.
  - Load parameters: sliders for requests per second and read/write mix, live mono numbers.
    Percentiles: histogram with p50/p95/p99 markers, one slow backend call drags the tail.
    Fan-out: one tweet fanning out to followers' caches against reading on demand, with a
    celebrity-account slider.
  - Book terms underlined; hover shows our own definition and the page ("DDIA 1e, ch. 1, Describing Load").
  - Ends with two scenario cards (classic, AI-native) as React Bits `SpotlightCard`, with time limit
    and stars.
- **Homepage (NeetCode-style, light blueprint paper like the rest):** floating nav (Books, Practice,
  How it works, Sign in with GitHub); hero with a large Inter 700 headline and a blue full stop
  ("Design the system. Then run it."), Start chapter 1 and Browse books buttons, a mono proof line
  from live counts; hero visual is a live mini-simulation on the real engine (requests as dots, a
  ticking p99, a load slider that tips it over); books shelf (DDIA live, AI Engineering coming) with
  our own typographic covers, progress bars and FREE pills; "How it works" as React Bits
  `ScrollStack` over the 8 steps; footer.
- **Scenario screen:** step rail with mono countdown; whiteboard fills the main area from Draw on;
  right panel per step. Palette on the left; inspector for components and arrows (ElasticSlider,
  Counter), including the inferred cache-aside link with a switch to turn it off. Live utilisation
  badges. Run drawer with invariant chips and histograms; bottleneck glows; references are unlabelled
  ticks before the reveal. Reveal worst to best as CardSwap cards with DecryptedText titles and a
  split view. Reviewer chat with tool-use chips.
- **Drill-in:** zooming into a component focuses the camera on it and opens a detail panel: settings
  the simulator runs, and a reasoning note for that component. A nested canvas inside a component is
  deferred (the design graph is flat).
- **Two gradings, stars:** structure graded by code (estimates, invariants, facts asked, against the
  references; gold star for beating the best), details and reasoning graded by Gemini over the overall
  and per-component notes, critiques pinned beside their component, labelled unvalidated.
- **Voice:** dictation into the reasoning boxes with the browser's Web Speech API (free, no model
  call; hidden where unsupported). Voice control of the canvas stays deferred (needs a model).

## Open

- "Admeon": which site or person.
- Which "deck components" the owner means, and which parts of the alternatives.
- Stats strip: kept on the assumption that "wrapped up" meant keep it; confirm.

## Redesign decisions (owner, 9 December 2026)

After the first build ("plain, centred, empty on phone; I learn visually"), the owner approved the
spec in .tsf/research/redesign.md and these changes to the decisions above:

1. Pages run full width up to 1,600px on a 12-column grid; no narrow centred column.
2. Diagrams are our own isometric scene kit (designed-to-scale style, our art), numbers from the simulator.
3. The celebrity audience slider runs 1 to 1,000,000 on a log scale, so the write fan-out overload is real.
4. The book page drops MagicBento and DotGrid; chapter 1 gets a SpotlightCard tile.
5. A 2px ink offset "pop" shadow on the primary action and the current step only; everything else flat.
6. JetBrains Mono for numbers and units only; labels and text in Inter; no tiny all-caps labels.
7. The blueprint grid stays only as the diagram floor and the home hero ground.
