# UI proof pass (lane d), 9 December 2026

Pages: `/`, `/books/ddia-1e`, `/books/ddia-1e/1`, both scenarios. WebKit at 1440x900 and 390x844, plus reduced
motion. Screenshots are in `.tsf/review/shots/` (`proof-<page>-<d|m>.png`, `proof-ht-<step>-<d|m>.png`).

## Defects in lane e's files (not fixed by lane d)

| # | File | Screen | Defect | Screenshot |
|---|---|---|---|---|
| 1 | `src/scenario/BoardScreen.tsx` (and `ScenarioShell.tsx`) | Draw, 390px | The three columns do not stack. The palette takes 175px, the whiteboard has no visible width and the right panel text is clipped at the screen edge. The Draw step is unusable on a phone. | `proof-ht-draw-m.png` |
| 2 | `src/scenario/BriefPanel.tsx` `Markdown` | Brief, both scenarios | Numbered lists (`1. 2. 3.`) are not parsed. The llm-latency-budget brief shows "1. Input safety check ... 2. Plan and retrieval query ... 3. ..." as one paragraph. Only `- ` lists work. | `proof-llm-d.png` |
| 3 | `src/scenario/ScenarioShell.tsx` | all steps | No way out of a scenario: the site nav is gone and there is no back link to the chapter or the home page. | `proof-hometimeline-d.png` |
| 4 | `src/scenario/StepRail.tsx` | all steps, 390px | The eight steps wrap onto two rows and the countdown sits on a third row, which costs about 130px of height before any content. Scroll the rail sideways or shorten the labels to the numbers. | `proof-hometimeline-m.png` |
| 5 | `src/scenario/ScenarioShell.tsx` | all steps | The page background is a finer, bluer grid than the `paper-grid` token in `app/globals.css`, so a scenario looks like a different site from the book page. Use `className="paper-grid"`. | `proof-hometimeline-d.png` |

## Defect in lane c's files

| File | Screen | Defect |
|---|---|---|
| `app/api/me/route.ts` | every page (nav) | A signed-out visitor gets a 500 when the database is unreachable (`DATABASE_URL is not set` in dev). A signed-out request needs no database: return `{ signedIn: false, owner: false }` when there is no session cookie. The nav falls back to "Sign in with GitHub", so nothing breaks on screen, but the console shows an error on every page. |

## Fixed in lane d's files

- Chapter page scrolled sideways on a phone (435px wide): the hidden term cards were wider than the screen. The cards
  now shift to fit and the article clips horizontally.
- Hero simulation boxes overlapped on a phone ("Load bala"): box width now shrinks and labels shorten to LB, DB.
- The explainer took the up and down arrow keys, which stopped the page scrolling. Only left and right move the step.
- "Coming" chapter tiles were at 55% opacity (low contrast); now 70%.
- Explainer slider labels squeezed the track on a phone; narrower label column below 640px.
- `/books/<book>/1` now works as well as `/books/<book>/ch01` (scenario routes use the number).

## Checked and fine

- Type: Inter for text, JetBrains Mono for every number on the home, book and chapter pages. Tokens match docs/ui.md.
- Overflow: no horizontal scroll at 390px on any page now.
- Reduced motion: hero sim stops (static frame), slider still updates p99 and utilisation; book title and counts are
  final at once; diagram replays jump to the end.
- Keyboard: term cards open on focus; sliders keep their arrow keys; `:focus-visible` outline is set globally.
- Signed out: nav shows "Sign in with GitHub"; book and chapter pages work without an account (progress is local).
