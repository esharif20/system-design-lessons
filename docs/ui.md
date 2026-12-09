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

## Open

- Progress: stars or scores.
- "Admeon": which site or person.
- Which "deck components" the owner means, and which parts of the alternatives.
- Homepage, chapter explainer, scenario screen (rounds 3 and 4).
- Stats strip: kept on the assumption that "wrapped up" meant keep it; confirm.
