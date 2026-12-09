# Redesign spec: wide, visual, step-driven

Written 9 December 2026 after the owner's review of the first build ("plain, centred, empty on phone, not enough DTS, chapter text hard to read, I learn visually").
Evidence: screenshots in `.tsf/research/shots/` (`dts2-*` = designed-to-scale, `ours-*` = localhost:3000), DOM and SVG inspection of DTS in Playwright WebKit, measured type and contrast, and the skills impeccable, better-layout, -typography, -colors, -motion, emil-design-eng, design-taste-frontend (incl. `references/app-screens.md`) and awwwards.
Rule: DTS is a reference for patterns only. Every path, gradient, icon and line of code is ours. Nothing is copied from its bundle or SVG.

## 1. What DTS does (teardown, `dts2-*`)

- **Shell** (`dts2-feed-s5-desk`): 46px top bar; three columns at 1440: course tree 254px, stage sheet ~860px, step rail ~323px. The page is an app that fills the viewport, with no centred column.
- **Stage** (`section.card.stage`, radius 12px): a HUD row of metric chips on top, Replay/Pause/Fit on the right, then the SVG canvas, a legend, and an "In this lesson" stepper with named steps underneath.
- **Chips**: `data-level` good/warn/bad with a coloured leading stripe; `is-changed` flashes on a step change (`dts2-feed-s7-desk`: "50,000,000" and "8+ min" go red).
- **SVG scene** (`svg.stage-svg`): one SVG with z-ordered layers `layer-floor`, `-links`, `-packets`, `-ents`, `-over`, `-hud`.
  - Entities are `g.ent[data-id]` of kinds block, crowd and panel: an isometric prism or cylinder with tone-coded faces, an ink outline, a stroked icon and an 800-weight label on the top face, and a blurred floor shadow.
  - New components get a green floor "spot" that fades in.
  - A saturated node glows red and carries a "100%" pill; a backlog shows as square packets queued on the link plus a red flag pill ("backlog: 50 M deliveries").
  - The queue is a dashed lane on the floor with jobs as dots and "1,200 JOBS WAITING" set in perspective (`dts2-queues-s3-desk`).
- **Packets**: `g.pkt.pkt--{req,back,write,push,msg,poison,held,slow,kill…}` holding one circle.
  - A `requestAnimationFrame` loop rewrites `transform` along straight link segments.
  - A packet is held at a node while it is "processed", then returns as `pkt--back` (sampled every 160ms on `#/caching/1`).
  - Link classes: `--dashed`, `--off`, `--beat`, `--cut`.
- **Camera**: the viewBox reframes per step to fit the components present (caching steps 1→3: y −146→−185). This is why scenes with few parts stay big (`dts2-caching-s3-desk`).
- **Step rail**: "STEP 5 / 12", a SOLUTION/PROBLEM/INSIGHT/SETUP tag and a two-line title; two short paragraphs; one callout (KEY IDEA lilac, GOOD TO KNOW green, WATCH OUT red); a "What changed" diff (+ added, − removed, ~ changed).
  - Back and "Next: <next step name>"; keyboard hints (← → step, R replay, Space pause); a "You'll learn" checklist.
- **Phone** (`dts2-feed-s1-phone-full`, `dts2-feed-s5-phone`): hamburger drawer; title; chips as a sideways strip with a peek; stage; legend with Replay/Pause/Expand; dot stepper; step card (the HUD requirement card moves into HTML); sticky Back/Next bar.
  - **Weakness:** the whole scene is scaled down, so labels render at 4–5px (measured `text` boxes at 390) and are unreadable. We must beat this.
- **Look**: warm paper, all-mono 13px UI, hard ink offset shadows on the active pill and primary button, tone per course module reused on folders, chips and tags.

## 2. Gap list (ours vs DTS vs skills)

| Page | Gap | Shots | Rule broken |
|---|---|---|---|
| All | Every page sits in `max-w-5xl` (1024px) centred; at 1440 a third of the width is empty. Nav is a floating boxed glass bar (`backdrop-blur`). | `ours-home-desk-full`, `ours-book-desk` | taste: equal margins with no void on one side, no glass or floating nav; better-layout: content bleeds, controls float |
| All, phone | Nav shows only the wordmark and Sign in, with no menu: Books, Practice and How it works are reachable only from the footer. | `ours-home-phone`, `ours-ch1-s5-phone` | awwwards: navigation one tap away |
| Home | The hero sim is four tiny 1px boxes with 9px labels. The shelf uses the left third with empty space to the right. "How it works" is eight identical 440px cards in a 768px column, 1,800px of near-empty screen. | `ours-home-desk-full` | taste: no rows of identical cards; no blank stretch over half a screen; one dominant image |
| Home, phone | 4,174px tall. The hero sim is cut below the fold and is still tiny. | `ours-home-phone-full` | awwwards: phone composed for 390, signature adapted |
| Book | 12 near-identical bento tiles, 11 of them "COMING"; tiny tracked-caps "COMING" labels; chapter 1 has no picture of what is inside. | `ours-book-desk` | taste: no identical cards, no tiny caps; app-screens: one element only this product has |
| Book, phone | 2,570px of stacked 130px "coming" cards; the live chapter is the only useful one. | `ours-book-phone-full` | better-layout: prefer a short view that links deeper |
| Chapter | The "diagram" is bar charts and empty boxes, not a system picture (`ours-ch1-s2-desk`: two bars, 18,875 vs 436,679 ops/s; `ours-ch1-s7-desk`: ten empty squares and "10%"). It is a 680×343px stage with no components, packets, camera or legend. | `ours-ch1-s1-desk`, `-s2-`, `-s3-`, `-s5-`, `-s7-` | owner: visual learner; awwwards: one signature moment |
| Chapter | Two navigations for one sequence (sections list left, steps list right). Step copy is 14px in a 320px rail. The callout uses a tiny caps "KEY IDEA" label. The stepper doesn't name the next step. | `ours-ch1-s2-desk` | taste: no tiny caps; better-layout: one primary action |
| Chapter | Long prose under the stage: 16px Inter at about 85 characters per rendered line (656px measure). Paragraphs run to 8–10 sentences of 3–4 ideas each. It isn't tied to the diagram: a "Show the diagram: step 1" link sends you back up. | `ours-ch1-full-desk` | better-typography: cap the measure at 60–75 characters |
| Chapter | The same fact shows two values: posts/s is 180 on step 1 and 174 on step 2. | `ours-ch1-s1-desk`, `ours-ch1-s2-desk` | app-screens: a fact shown twice is one variable |
| Chapter, phone | Stacked as sections list, stage, prose, then 8 step rows. At step 5 the stage is scrolled away and the step text is under the nav; there is no sticky Back/Next. | `ours-ch1-s1-phone`, `ours-ch1-s5-phone` | better-layout: critical action in stable chrome |
| Scenario | Brief, Clarify and Estimate are a 640px card centred on empty graph paper. The countdown is alone at the far right. The rail is 8 equal boxes. | `ours-scenario-s1-desk`, `ours-scenario-s2-clarify-desk`, `ours-scenario-s3-estimate-desk` | taste: the far side closes the void |
| Scenario | The board is a blank Excalidraw with its stock toolbar and nothing on it to start from; the right panel is one paragraph for the whole step. | `ours-scenario-s4-draw-desk`, `ours-scenario-s5-run-desk` | app-screens: most frequent job one click away |
| Scenario, phone | The rail shows bare numbers 1–3; the palette scrolls sideways off-screen; the instructions sit below the board. | `ours-scenario-s4-draw-phone` | better-layout: hint at hidden content |

Measured: muted `#5e6e82` on paper `#fcfdff` = 5.12:1 (passes AA). Faint `#a3b1c6` = 2.14:1, so use it only for disabled or decorative marks, never text.

## 3. Rule decisions (owner sign-off: deltas to `docs/ui.md`)

The brief wins over a skill's house style (impeccable). These are the calls, per surface.

| Topic | Decision |
|---|---|
| Mode | Home = Persuade: taste house rules minus the exceptions in this table (grid ground, mono numbers, pop shadow, scene tones). Book and chapter = Read. Scenario = Operate (app-screens rules: hairlines and repeated panels are fine there). |
| Grid paper | Keep the blueprint grid, owner-agreed, but only as the stage floor (projected isometrically) and the home hero ground. Drop it behind cards and pages. |
| 1px boxes | Replace them with tone steps: paper `#fcfdff` on a page tint `#f3f5f9`, radius 10px. Lines stay only in tables, inputs and the whiteboard. |
| Mono | Keep JetBrains Mono for numbers and units (owner-agreed exception to taste "no mono"). Labels and step text go to Inter. |
| Tiny caps | Drop them ("KEY IDEA", "CLASSIC", "COMING", "COMPONENTS"). Use a sentence-case 13px 600 label instead. |
| Numbering | The stepper is a real `<ol>`, so numbers stay, without zero padding ("1" not "01"). Remove numbering elsewhere (How it works). |
| Shadows | Flat by default. Owner-wanted DTS "pop": a 2px ink offset shadow on the primary action and the current step dot only, an exception listed for sign-off. Scene blocks get no blur shadows (see §5). |
| Gradients | None. The scene uses flat three-tone faces. |
| Theme | Light only (unchanged). |
| Nav | Plain full-width 56px bar (no glass); phone gets a menu button and a sheet. |
| Book page | Drop `docs/ui.md`'s MagicBento grid and DotGrid background (they make the identical-tile wall). Keep SplitText, CountUp, DecryptedText. |
| Explainer diagrams | Replace the bar-chart diagrams with scene-kit scenes. Diagrams still run on `src/sim`, as agreed. |

## 4. Layout system

- **Frame**: full width, outer margin `clamp(16px, 2.5vw, 40px)`, 12-column grid, 24px gutter (16px on phone).
  - Content max width is **1600px**, used only on screens wider than that. There is no `max-w-5xl` page column.
  - Running text is capped by measure, never by the page: `max-inline-size: 34rem` (about 66 characters at 17px). `65ch` is too wide: our 656px `max-w-prose` measured about 85 characters a line at 16px.
- **Breakpoints** (from content, container queries for components):

| Name | Width | Notes |
|---|---|---|
| phone | <640 | |
| tablet | 640–1023 | |
| laptop | 1024–1279 | |
| desktop | ≥1280 | |
| wide | ≥1600 | Margins grow, columns don't. |

- **Type** (better-typography): body 17px/1.6 for reading, 16px/1.5 UI, 14px/1.45 secondary, 13px labels.
  - Step titles 24px/1.2 600 −0.015em; page h1 `clamp(36px, 5vw, 64px)`/1.05 −0.03em.
  - Mono numbers 15px in chips, 28px in the lead chip.
  - `text-wrap: pretty` on paragraphs and `balance` on headings.
- **Chapter page** (an app shell, `100dvh`, no page scroll on desktop):

| Width | Layout |
|---|---|
| desktop | Bar 56px. Grid `248px | minmax(0,1fr) | 440px` (400px at 1280–1439). Left: chapter tree (sections → steps, with progress). Centre: chips, stage (fills the remaining height, minimum 520px), legend and controls, named stepper. Right: step panel (§6), Back/Next pinned to its foot. |
| laptop | The tree becomes a drawer behind a "Chapter" button in the bar; grid `minmax(0,1fr) | 400px`. |
| tablet | Stage full width at 16:10, sticky; the step panel scrolls under it; Back/Next bar fixed at the bottom. |
| phone | Chips strip (sideways scroll, 24px peek). Stage sticky at the top, `aspect-ratio: 4/5`, max 56dvh, with the per-step phone camera (§5). Step panel below. A fixed bottom bar holds Back, a dot stepper with the current name, and Next. `scroll-padding-block-start` is set to the bar height. |

- **Home**:
  - desktop: hero is a 5/7 split. Left: h1, one sentence, Start chapter 1, proof line. Right: a live scene-kit mini scene that bleeds to the right edge (the real renderer: crowd → LB → app → DB with a load slider).
  - Then a books band: cover left (4 cols), chapter list and progress right (8).
  - Then How it works: a pinned two-column sequence, step words left (5 cols), a real interface fragment of that step right (7 cols, `data-ui`).
  - tablet: hero stacks (text, then the scene at 16:10, full width); books band stays two columns; How it works fragments go under their words.
  - phone: hero text, then the mini scene at full width, 4:5, labels at least 12px. Books as one row each; How it works as one card per step with its fragment.
- **Book**:
  - desktop: left 4 cols sticky: typographic cover, stats (CountUp), Continue. Right 8 cols: the chapter 1 feature tile with a looping scene thumbnail (the prototype's step 3), then coming chapters as a two-column compact list (title and one line on what it will cover), not tiles.
  - tablet: cover and stats as a top band (cover left, stats and Continue right), then the chapter 1 tile full width, then the two-column list.
  - phone: cover strip, Continue, chapter 1 tile, compact list (about 900px total instead of 2,570).
- **Scenario**:
  - desktop: bar = back link, rail as a segmented progress bar with names, countdown chip.
    - Brief, Clarify and Estimate become two panes: brief always on the left (400px, collapsible), workspace on the right. The workspace is the Q&A thread or estimate sheet, with the brief's load drawn as a scene (crowd with "to be designed" API) above it.
    - Draw and Run: palette 220px (the scenario's own `palette` list), board fills, inspector 340px.
  - tablet: brief becomes a slide-over from the left; palette collapses to an icon rail (55px); inspector is a bottom sheet.
  - phone: rail = current step name with a "3 of 8" progress bar; palette and inspector as bottom sheets; board full-bleed.

## 5. Scene kit (diagram system)

**Tech**:
- One `<Scene>` React component renders **scene data** into one inline SVG; there are no bespoke diagram components.
- Entity state uses `motion` (`motion.g` with `animate`, inside `MotionConfig reducedMotion="user"`).
- Packets run on **one GSAP ticker** (`gsap.ticker.add`). Positions are written to refs with `setAttribute("transform")`; there is no React state per frame.
- Camera: the viewBox is tweened with a motion value (0.6s, `cubic-bezier(0.77,0,0.175,1)`). No canvas; one scene keeps under about 120 packets.
- Chips, legend, callouts and requirement cards are HTML around the SVG.
- Files: `src/scene/{types.ts, iso.ts, primitives/*.tsx, Scene.tsx, packets.ts, camera.ts, bind.ts}`. `src/explainer/diagrams/*` is retired once the chapter is ported.

**Projection and style (ours)**:
- 2:1 dimetric: `sx = (x − y)·28`, `sy = (x + y)·14 − z·28`, on a cell grid.
- Blocks have chamfered (not rounded) top edges, flat faces (top L≈0.97, left L≈0.91, right L≈0.85 of the tone) and a 1.5px ink `#14181f` outline. One 1px white inner edge on the top face.
- Grounding is a flat footprint tile one tone darker on the floor; there are no blur shadows or gradients.
- Our 24px line icons from `src/scenario/componentMeta.tsx` are projected onto the top face (skewed with the iso matrix). The label is Inter 600, on an HTML overlay (below).
- The floor is the blueprint grid projected iso: fine lines `--grid-fine`, major every 5 cells `--grid-major`.

**Category tones**: one meaning per hue, each at least 15° from the accent (262°) and from status. Build the ramps with a colour library per better-colors and measure before use. Values are targets.

| Tone | Used by | OKLCH top face |
|---|---|---|
| neutral | client, users crowd, author | `0.97 0.005 255` |
| compute | load_balancer, app_server, fan-out workers | `0.95 0.035 240` |
| memory | cache, timeline caches | `0.95 0.045 190` |
| storage | database, post store, shards | `0.95 0.04 305` |
| async | queue | `0.96 0.06 95` |
| model | llm_call | `0.95 0.045 355` |

Status keeps `--bad #c2410c` (saturation, overload, failure, always with an icon and words) and `--good` (pass ticks only). The accent `#004add` marks only the user's own action and the current step.

**Primitives** (keyed to `COMPONENT_TYPES`, plus three teaching extras):

| Primitive | Form | State it can show |
|---|---|---|
| `client` | Thin slab with a raised screen (accent-tint face) | sending, waiting |
| `crowd` | Floor slab with pawns (cylinder and head), count = log scale of users; pill "5,820 reads/s" | volume |
| `load_balancer` | Low wide block, fan icon | util |
| `app_server` | Stacked slabs, one per instance up to 4, then a "×32" tag | util, instances |
| `cache` | Block, bolt icon; `timelines` variant shows list slots on its right face that fill as posts land | util, hit/miss, fill |
| `database` | Cylinder; `shards: n` draws up to 8 small cylinders in a row | util, saturated |
| `queue` | Open dashed lane on the floor; messages as squares; depth label set along the lane | depth, lag |
| `llm_call` | Block with a speech-notch top, token meter on its face | util, tokens |
| `followers` | 4×3 grid of mini tiles (one per follower) plus a "+63" tag; each tile has a timeline stack that grows | fan-out landing |
| `link` | Orthogonal iso routing along grid axes (L-shaped, ours, unlike DTS's diagonals), 1.75px ink, arrowhead | `idle`, `active`, `async` (dashed), `cut` (red dashes and ×), `off` (faint) |
| overlays | Utilisation pill above each node (bar, mono %, red at ≥100% with ⚠), flag pill for warnings, `+ new` floor tile pulse on add | |

**Labels on every screen**:
- Names, pills and flags live in an HTML overlay positioned by projecting the node's anchor through the current camera, at fixed CSS sizes (13px name, 12px pill).
- They never scale with the SVG, so they stay legible on phone at any zoom. This fixes DTS's 5px labels (`dts2-feed-s5-phone`).
- If two labels collide, the lower-priority one collapses to an icon chip that expands on tap.
- The overlay repositions on every frame of a camera tween, on the same GSAP ticker as the packets, so labels never drift from the SVG.

**Scene data** (`src/scene/types.ts`):
```ts
type Tone = "neutral"|"compute"|"memory"|"storage"|"async"|"model";
type Entity = { id: string; kind: ComponentType|"crowd"|"followers"|"author"; at: [x: number, y: number]; label: string; tone?: Tone; shards?: number; instances?: number };
type LinkStyle = "idle"|"active"|"async"|"cut"|"off";
type SliderSpec = { id: string; label: string; min: number; max: number; scale: "linear"|"log"; input: string /* FanoutInput key */ };
type Link = { id: string; from: string; to: string; ops: string[] };
type Flow = { link: string; op: "read"|"write"|"fanout"|"reply"|"fail"; perSecond: number; fanout?: number };
type Chip = { id: string; label: string; value: string; level: "ok"|"warn"|"bad"; changed?: boolean };
type StepState = { id: string; title: string; tag: "setup"|"problem"|"solution"|"insight"|"recap";
  show: string[]; links: Record<string, LinkStyle>; flows: Flow[]; util: Record<string, number>;
  flags: { at: string; text: string; level: "warn"|"bad" }[]; chips: Chip[];
  camera: { focus: string[]; phoneFocus?: string[] }; body: string[]; callout: { kind: "key"|"good"|"watch"; text: string };
  changed: { sign: "+"|"−"|"~"; text: string }[]; control?: SliderSpec;
  panes?: { label: string; show: string[]; links: Record<string, LinkStyle>; flows: Flow[]; util: Record<string, number> }[] }; // side-by-side compares
type Scene = { id: string; entities: Entity[]; links: Link[]; legend: Flow["op"][]; steps: StepState[] };
```
- A step is pure data: which entities exist, link styles, flows, utilisation, chips, flags, camera focus, copy and the diff.
- `bind.ts` fills `util`, `chips` and `flows` from the simulator for the current slider values, so a step file never holds a computed number.

**Binding to the real simulator (honest)**:
- `SimResult` gives per-node `utilisation`, `throughputRps` and `bottleneck`, per-op `p50/p95/p99Ms`, and `queueLagMs`. It has no trace and no per-edge counts.
- So: **chips, pills and flags carry real numbers. Packets are illustrative.**
  - Visual packets per second on a link is `clamp(1, 10, log10(op perSecond))` per op on that edge.
  - A fan-out edge emits `min(fanout, 12)` packets per event with a "×75" tag.
  - Packets queue at a node with `utilisation ≥ 1`, up to a line of `min(util, 4)·3` held squares.
  - Packet shape follows op kind (circle read, square write, diamond fan-out, ring reply, × fail), so colour is never the only carrier.
- `model.ts` additions needed (pure functions, same `analyse` calls):
  - `fanoutScene(design, input)` returning `{ nodes: Record<id, {util, rps}>, readP99Ms, opsPerSecond, overloaded }` from `r.nodes` and `r.ops.read.p99Ms`. Today `fanoutNumbers` returns only summed ops, max util and overloaded.
  - `lookupsPerRead(design, f)`: `averageFollowers` for read, 1 for write; this is input arithmetic, labelled as such.
  - One source for posts/s: `diagrams.json` `fanout.postsPerSecond`, so 180 vs 174 is gone.

**Motion** (better-motion, emil): entity add = opacity plus 8px rise, spring `{duration: 0.4, bounce: 0}`, floor tile pulse; remove = 150ms fade; util pill width 300ms ease-out; chip `changed` = 600ms tint flash plus CountUp, once per step; step change = camera tween 0.6s, then packets restart. Controls: Replay (R), Pause (Space and a button), steps (← →). The ticker pauses when the stage is offscreen (IntersectionObserver) or the tab is hidden.

**Reduced motion**: no travelling packets; each active link shows a static flow mark (arrowhead plus "×75 per post" or "5,820/s"); held work is a static stack of squares; the camera cuts with a 200ms opacity cross-fade; chips change without counting. Everything a step teaches stays visible.

**Phone**: each step names `phoneFocus` (2–3 entities) and the camera frames just those at 4:5; a "Whole system" toggle zooms out (labels stay 12px via the overlay); requirement and HUD cards render as HTML in the step panel; at most 40 packets.

## 6. Chapter explainer pattern

- **One step = one diagram state, 2–4 sentences, one callout.**
  - Sentences of at most 25 words, one idea each, in present tense, naming what moves on the stage ("Watch the post store turn red").
  - Copy sits in the step panel at **17px/1.6**, about 45–50 characters a line in the 440px panel (384px text box). That is short-block reading, inside taste's 45–75 text range; long-form stays at 34rem.
  - Title is 24px; the callout is 16px on a tone-tinted fill, with a 13px 600 sentence-case label ("Key idea", "Good to know", "Watch out").
  - "What changed" is 14px with +/−/~ glyphs. "Next: <name>" is the one filled button.
- **Where the copy lives**: `content/ddia-1e/ch01/scenes/<scene>.ts` (step data plus copy). `explainer.mdx` keeps its sections as the chapter tree's headings.
  - Its long paragraphs are rewritten into step `body` arrays. Nothing the book says is lost: each paragraph maps to one or more steps, and a reviewer checks the mapping table before the mdx prose is deleted.
  - Page references stay inline ("(p. 31)") at the end of the sentence they support.
- **Terms**: book terms stay underlined with a dotted underline (better-typography). Hover on pointer devices, tap on touch: a popover with our definition and "DDIA 1e, ch. 1, p. 29". Keyboard-focusable, Esc closes.
- **Under the stepper on desktop**, an optional "Read more" disclosure per section holds at most 120 words of deeper notes at 17px/1.6, 66ch. It is collapsed by default and never needed to follow the steps.
- Chapter 1 becomes **3 scenes**: Fan-out (prototype below), Percentiles (a sorted-times strip into a histogram on a `PCT_GRAPH` scene), and Tail and growth (one request fanning to N backends; scale up vs out on `LOAD_GRAPH`). That is 14–18 steps total.

## 7. Per page: React Bits and skill rules

Present in `src/ui/bits`: Counter, CountUp, DecryptedText, DotGrid, ElasticSlider, MagicBento, ScrollStack, SplitText, SpotlightCard, Stack. "To copy in" means not yet in the repo (from reactbits.dev, MIT + Commons Clause).

| Page | React Bits | Skill rules that govern it |
|---|---|---|
| Home | SplitText (h1, once), CountUp (proof line), ElasticSlider (hero load), ScrollStack (How it works, full-width two-column cards with fragments), SpotlightCard (book covers) | taste: headline at most 2 lines, one dominant image (the live scene), no identical cards, no blank stretch, equal margins, 8+ moving elements; awwwards: one signature (hero scene), phone composed for 390; better-motion: stagger 100ms only on the hero |
| Book | SplitText (title), CountUp (stats), SpotlightCard (chapter 1 tile), DecryptedText (coming title on hover, pointer only). Drop MagicBento and DotGrid: they produce the identical-tile wall. | taste: no tiny caps; better-layout: order by importance, one primary action (Continue); better-typography: tabular nums on stats |
| Chapter | CountUp (chip values on change), Counter (step "5 of 6"), ElasticSlider (in-step sliders), Stepper (to copy in, or our own `<ol>`) | better-typography: 45–50 characters in the step panel, 60–75 for long-form, 17px body, line-height 1.6; better-motion: transitions not keyframes for state, exact springs, reduced-motion gate; better-layout: sticky Back/Next, `minmax(0,1fr)`, `flex-shrink:0` on icons; better-colors: one hue one meaning, measure every chip pair; emil: no animation on keyboard stepping beyond the camera, press scale 0.97 |
| Scenario | ElasticSlider and Counter (inspector), CardSwap (reveal, to copy in), DecryptedText (reveal titles), SpotlightCard (end cards) | app-screens: framed-sheet shell, hairlines allowed, most frequent job one click away, evidence beside the answer; better-layout: palette and inspector as bottom sheets on phone; better-typography: inputs 16px on phone |
| All | none on body text | impeccable craft floor: read `reference/craft-floor.md` before each UI edit; awwwards: nav visible, focus states, skip link |

## 8. First prototype for sign-off: "Fan-out on write vs read" (6 steps)

Route `/books/ddia-1e/1?scene=fanout`, behind a flag, beside the current explainer. Build order: kit (`iso.ts`, block, cylinder, crowd, followers, link), overlay labels, ticker, bind, steps. Inputs: `diagrams.json` `load-parameters.fanout` (reads 5,820/s, posts 174/s, followers 75, celebrity max raised to 1,000,000, see below).

| # | Tag | Stage | Real numbers (call) | Callout |
|---|---|---|---|---|
| 1 | setup | Users crowd → Timeline API ("to be designed", dashed outline); author pawn; requirement card: "timeline opens fast; a post may take seconds to arrive" | chips: reads/s 5,820, posts/s 174, followers 75 (`diagrams.json`) | Key idea: reads outnumber posts 33 to 1. |
| 2 | problem | Fan-out on read: API → post store (8 shards). Each read sends 75 lookups (diamond burst ×75). Store pill goes red and packets pile up. | `fanoutScene("read")`: store ops/s (436,679 today), util (682%), flag "6.8× over capacity"; lookups per read 75 | Watch out: work per read grows with followers. |
| 3 | solution | Swap the store for timeline caches (16). Author posts once: one square to API, then 75 copies land in follower tiles, stacks grow. Reads are 1 lookup each. | `fanoutScene("write")`: ops/s (18,875), util (6%); cache writes/s 13,050 (`cacheWritesPerSecond`); lookups 1 | Good to know: pay once at write time, read for free. |
| 4 | insight | Both designs side by side via `panes` (split at desktop; a two-tab toggle on tablet and phone). Same chips for each. | `fanoutScene` for both, `readP99Ms` added as "Timeline load" | Key idea: move work to the rarer operation. |
| 5 | problem | Celebrity author; log slider for audience 1 → 1,000,000. Fan-out burst grows; the cache pill climbs. | `fanoutScene("write", {celebrityAudience})` per slider value; flag when `overloaded` | Watch out: followers per account is a load parameter. |
| 6 | solution and recap | Hybrid: ordinary posts fan out; the celebrity's posts go to the post store and are merged at read (dashed link). Recap chips for read, write and hybrid. | `fanoutScene("hybrid")` at the slider value; all three designs in chips | Key idea: fan out the many, merge the few. |

**Prerequisite for step 5 (run 9 Dec with `tsx` on `fanoutNumbers`)**: write fan-out is 5.9% at audience 1, 37.1% at 20,000, 99.6% at 60,000 and 115% at 70,000, so it overloads only above about 60,300 followers. Read stays 682% and hybrid 9.1% at every audience.
- Today's `largestAudience` of 20,000 can never turn the pill red. Raise it to 1,000,000 in `diagrams.json` (DDIA cites accounts with over 30 million followers) and make the slider log scale from 1 to 1,000,000, so red arrives about 70% along the track. Don't fake the red.

**Sign-off criteria**: shots of every step at 1440, 1024, 768 and 390 plus reduced motion; labels at least 12px on phone; no horizontal overflow; every chip number traceable to a `model.ts` call; packets pause offscreen; the six steps can be followed on a phone without scrolling the stage away.
