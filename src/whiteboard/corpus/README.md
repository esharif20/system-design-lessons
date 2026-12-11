# Drawing corpus (GH-98)

Real drawings of our problems, made in the board on the dev server by Playwright, for acceptance of
drawing → simulation. 7 scenarios × 4 styles = 28 drawings, one folder per scenario.

| Scenario | Folder | Where it was drawn |
|---|---|---|
| slice.video-streaming.play-position | `play-position/` | slice, Build mode |
| slice.ticketing.event-page | `event-page/` | slice, Build mode |
| slice.ride-hailing.stadium-requests | `stadium-requests/` | slice, Build mode |
| one-database-melts | `one-database-melts/` | problem board |
| cache-goes-down | `cache-goes-down/` | the one-database-melts board (its own page is a prediction question with a read-only board; the Lead agreed this on 11 Dec 2026) |
| burst-you-cannot-absorb | `burst-you-cannot-absorb/` | problem board |
| ddia-1e.1.home-timeline | `home-timeline/` | capstone, Draw step |

## Files per drawing

- `<id>.excalidraw`: the board's own scene as it saved it (the elements the page keeps in
  localStorage after Excalidraw's normalisation and the board's own fix-ups), in an `.excalidraw`
  wrapper. Nothing in it is hand-written.
- `<id>.png`: a screenshot of the board when the drawing was finished.
- `<id>.intent.json`: what the learner meant. The intent for every drawing was fixed before it was
  drawn and before anything was run; the element ids were filled in from the drawing.

## Styles

- `kit`: palette components, tuned in the inspector. On problem boards the kit drawing edits the
  problem's start design, as a learner does.
- `freehand`: plain labelled rectangles and labelled arrows; counts in the labels ("x10", "3 shards").
- `messy`: return arrows, an arrow that stops short of its box, stacked copies meaning replicas or
  instances, a frame, a line instead of an arrow, a title and notes (one has a legend).
- `tempting`: the design that should fail (the scenario's naive reference or its listed wrong fix).

## Intent fields beyond the issue's schema

- `nodes[].copies`: the boxes drawn as copies of this one. They are the replicas or instances in
  `params`, never nodes of their own. The count of boxes is the count in `params`.
- `edges[].elementIds`: the arrows or lines that draw the edge.
- `edges[].missOf`: the cache node this edge falls back from (cache-aside).
- `edges[].fanout`: when the learner wrote a fan-out on the arrow.
- `ignore` also lists return arrows and frames: they are drawn, and must not become edges or nodes.

Every arrow and line on a board is either an edge's or ignored, and every id in an intent exists in
its scene; `corpus.test.ts` checks both.

## Known limits of the drawing

- The rate limiter's slider steps from 1, so a limit of 1,000 is held as 1,001 and 60,000 as 60,001.
  The intent keeps the number the learner meant.
- Mean service time was not set on kit drawings (the slider did not take 1 ms); the intent leaves it
  out too.
- Independence: whoever drew and labelled these never read `src/whiteboard/read/**` or
  `src/labs/design/**`. Drawings with `heldOut: true` (a third, spread across scenarios and styles)
  are not to be used while fixing the reader.

## Drawing again

`node src/whiteboard/corpus/draw/run.mjs src/whiteboard/corpus/draw/specs-slices.mjs [ids...]` with
the dev server running. Each spec holds the intent (keys, not ids) and the steps a learner takes:
palette drops, inspector values, rectangles, arrows, labels, copies, a frame.
