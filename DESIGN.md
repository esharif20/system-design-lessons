---
version: 1
name: System design practice
description: >-
  A blueprint-paper learning site that teaches system design from the books. Pale paper and ink, one
  blueprint blue for action, isometric diagrams on a graph-paper floor. The words around the diagrams
  read like a well-set technical book: a serif display face for headings, a plain engineering sans
  for everything you read or operate, and mono only where a number is measured.
  Structure follows the "claude" DESIGN.md from awesome-design-md (MIT): an editorial serif display over
  a humanist sans, sentence case, few weights. Palette, faces, components and rules are our own.

colors:
  paper: "#fcfdff"        # every reading surface
  page: "#f3f5f9"         # the tint behind sheets (chapter shell, book page)
  ink: "#14181f"          # text, outlines, the 2px pop shadow
  body-aside: "#3b4656"   # the "From the book" aside
  muted: "#5e6e82"        # secondary text, labels; 5.2:1 on paper
  faint: "#a3b1c6"        # rules and disabled only, never text
  grid-fine: "#ebf0f5"
  grid-major: "#d4dce8"   # hairlines and card edges
  accent: "#004add"       # blueprint blue: primary action, current step, links
  accent-hover: "#0036a3"
  key-tint: "#eef0fb"     # the key-idea statement
  gold: "#9a6700"         # warnings on paper
  gold-ink: "#7a5200"     # gold text on the warm tint
  warn-tint: "#fbf3df"
  good: "#15803d"
  good-tint: "#eaf6ee"
  bad: "#c2410c"
  bad-tint: "#fcefe8"

typography:
  display:   { fontFamily: "Newsreader, Georgia, serif", fontSize: "clamp(44px, …, 76px)", fontWeight: 400, lineHeight: 1.02, letterSpacing: "-0.025em" }
  h1:        { fontFamily: "Newsreader, Georgia, serif", fontSize: "clamp(34px, …, 48px)", fontWeight: 400, lineHeight: 1.08, letterSpacing: "-0.02em" }
  h2:        { fontFamily: "Newsreader, Georgia, serif", fontSize: "clamp(26px, …, 34px)", fontWeight: 400, lineHeight: 1.15, letterSpacing: "-0.015em" }
  h3:        { fontFamily: "Newsreader, Georgia, serif", fontSize: 24px, fontWeight: 500, lineHeight: 1.2, letterSpacing: "-0.01em" }
  title:     { fontFamily: "IBM Plex Sans, Helvetica Neue, Arial, sans-serif", fontSize: 19px, fontWeight: 600, lineHeight: 1.3 }
  lede:      { fontFamily: "IBM Plex Sans", fontSize: 19px, fontWeight: 400, lineHeight: 1.55, color: muted }
  body:      { fontFamily: "IBM Plex Sans", fontSize: 17px, fontWeight: 400, lineHeight: 1.65 }
  ui:        { fontFamily: "IBM Plex Sans", fontSize: 15px, fontWeight: 400, lineHeight: 1.45 }
  label:     { fontFamily: "IBM Plex Sans", fontSize: 14px, fontWeight: 500, lineHeight: 1.35 }
  caption:   { fontFamily: "IBM Plex Sans", fontSize: 13px, fontWeight: 400, lineHeight: 1.45, color: muted }
  aside:     { fontFamily: "Newsreader", fontStyle: italic, fontSize: 17px, lineHeight: 1.55, color: body-aside }
  number:    { fontFamily: "JetBrains Mono, ui-monospace", fontVariantNumeric: tabular-nums }

rounded: { sheet: 10px, chip: 8px, pill: 999px, cover: 0 }
spacing: { edge: "clamp(16px, 2.5vw, 40px)", gap: 16px, panel: "22px 24px" }
---

## Overview

The diagrams carry the product's character; the type has to stand beside them without competing or
looking generic. The voice is a technical book: headings in a serif with real optical sizes, text in a
sans drawn for engineering documentation, numbers in mono. Everything is sentence case. Hierarchy
comes from the face first, then size, then weight; never from capitals or tracking.

## Colors

Palette per docs/ui.md "Redesign decisions": paper and ink, blueprint blue for action, the graph-paper
grid only as the diagram floor and the home hero ground. Tints mark meaning, not decoration: blue tint
for the key idea, green for good, warm for watch-out and the book, red-orange for overload. Secondary
text is `muted` (5.2:1); `faint` is never text. Gold text on the warm tint uses `gold-ink`.

## Typography

### Faces

- **Newsreader** (Production Type, SIL OFL), variable with an optical-size axis: display, h1 to h3,
  the wordmark, and the italic "From the book" aside. Regular weight at large sizes; 500 at h3.
- **IBM Plex Sans** (IBM, SIL OFL), variable: body, interface, labels, chips, scene labels.
- **JetBrains Mono** (JetBrains, SIL OFL): numbers and units only, always `tabular-nums` (owner
  decision 6). Never for labels or words.

All three are self-hosted through `next/font` and free under the OFL, so docs/costs.md has no entry.

### Roles

Use the role classes in app/globals.css (`.t-display`, `.t-h1`, `.t-h2`, `.t-h3`, `.t-title`,
`.t-lede`, `.t-body`, `.t-ui`, `.t-label`, `.t-caption`, `.t-aside`) or the matching `--t-*` sizes. A
role is size, leading, tracking and weight decided together; do not set them one by one.

### Rules

- Sentence case everywhere. No all-caps labels, no tracked-out small text.
- Body copy 17px, measure at most 34rem (about 65 characters); `text-wrap: pretty` on paragraphs,
  `balance` on headings.
- Weights: 400 and 500 for the serif; 400, 500 and 600 for the sans. Nothing lighter than 400 below
  28px.
- Tracking: negative on the serif from h3 up (-0.01 to -0.025em); zero on body; never positive.
- Typographic punctuation in rendered strings: curly quotes, en dashes in ranges, the ellipsis.

## Layout

Full width to 1,600px on a 12-column grid with `edge` padding. The chapter page is tree, stage and step
panel; on phones the stage is sticky above the panel and a bottom bar carries Back and Next.

## Components

- **Step panel**: meta line (section in ink, step count in mono), the step title in the serif, body in
  the sans, then the key idea as a larger statement on the blue tint. The requirement is outlined, not
  tinted. "From the book" is an aside: italic serif below a hairline, its reference a caption. "What
  changed" is a quiet muted list.
- **Chips**: caption label over a mono value; the lead chip's value is larger. Level colours only for
  warn and overload.
- **Cards**: not every block is a card. Sheets (panel, sidebar) are cards; a cover or plate inside a
  sheet is a section divided by a hairline, never a card in a card. Scenario cards lead with a serif
  title; their kind is a sentence-case label.
- **Buttons**: primary is accent with the 2px ink pop shadow; the current step shares the shadow;
  everything else is flat.
- **Wordmark**: "System design." in the serif, the full stop in accent.

## Do's and don'ts

Do
- Let the serif carry headings and the sans carry everything you scan or click.
- Put numbers in mono with tabular figures, and only numbers.
- Give the one thing to remember (the key idea) more weight than the supporting asides.

Don't
- Use Inter or the platform sans as the voice of a page.
- Set labels in tiny capitals or mono to look "technical".
- Wrap every block in the same rounded white card, or nest cards.
- Put a coloured bar down one side of a box.

## Responsive behaviour

Breakpoints at 640, 1024, 1280, 1440 and 1600px. Display and heading sizes are fluid between their
clamps; body stays 17px. Phone text never drops below 13px; inputs are 16px.

## Known gaps

The scenario screens still use Tailwind's neutral greys in places instead of `muted`; they render the
same contrast and are the next clean-up.
