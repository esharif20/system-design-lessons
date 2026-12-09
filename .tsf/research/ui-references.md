# UI references: what they do (research only, no direction)

Fetched 2026-12-09 by curl (HTML, CSS, JS bundles) plus headless WebKit (Playwright 1.58, already installed) at 1440x900.
Screenshots: `/Users/eshansharif/dev/projects/system_design_maxing/.tsf/research/shots/` (devmaxx-home, devmaxx-day9, devmaxx-quiz, dts-home, dts-practice, dts-blueprints, dts-cheatsheets, dts-lesson-latency, arduino-home2).
Computed values below come from `getComputedStyle` in the browser; hex values come from the served CSS custom properties.

## Who is "Admeon"?

Unclear. The string "admeon" appears nowhere in the HTML, CSS or JS of any of the three sites.
- devmaxx.dev "Advent of System Design" is by "Arjay", a software engineer and content creator; the brand is Devmaxx, tagline "The Duolingo for system design" (https://www.devmaxx.dev/advent/about, 404 page title).
- designed-to-scale.vercel.app and learn-arduino-red.vercel.app are both credited to Dilum Sanjaya (@DilumSanjaya on X) in the page footer and in JSON-LD (https://designed-to-scale.vercel.app/).
- "Admeon" may be a speech-to-text slip for another name; the owner should confirm which site (or person) is meant.

## 1. devmaxx.dev, Advent of System Design, day 9 (https://www.devmaxx.dev/advent/day/9)

Stack: Next.js App Router with Turbopack and next/font. Plain bespoke CSS (`.adv-*` classes), with Tailwind v4 variables only for the odd utility (`--text-sm`, `--radius-lg`). No shadcn, Radix, `data-slot`, framer-motion, GSAP, d3 or xyflow in the home/day chunks (grep of all initial JS). Auth/progress through Supabase (signup link on the day page). The quiz and build UI loads after "Start quiz" (button shows "Starting..."), so the simulator UI itself was not inspected.

Fonts (self-hosted by next/font, woff2 under `/_next/static/media/`):
- Sans: Inter latin, variable 400-600, exposed as `--adv-sans`. The root layout also loads Schibsted Grotesk (400-900) on `<body>` as a fallback, but the `.adv` wrapper overrides it with Inter.
- Mono: JetBrains Mono latin, 400-700, exposed as `--adv-mono`. A second root-layout mono is IBM Plex Mono.
- Both have size-adjusted Arial fallbacks (`ascent-override`, `size-adjust`) to avoid layout shift.

Type scale (computed):
| Role | Size / line-height | Weight | Tracking | Notes |
|---|---|---|---|---|
| Page H1 "Advent of System Design" | 40/40px (30px on mobile) | 500 | -0.02em (-0.8px) | Day title H2 is 32/1.1 |
| Body (`.adv`) | 15px / 1.5 (22.5px) | 400 | normal | `-webkit-font-smoothing: antialiased` |
| Buttons | 14px / 21px, min-height 40px | 500 | normal | ghost variant 13px |
| Module header | 13px | 400 | normal | module number 18px/600 tabular-nums |
| Labels / tags | 12px | 400 | normal | muted slate |
| Meta values (stars, countdown) | 12px / 18px mono | 400-500 | normal | tabular figures |

Colours (`.adv` scope): paper `#fcfdff` (page bg on body `#f6f6f8`), ink `#14181f`, muted `#5e6e82`, faint (borders) `#a3b1c6`, grid-fine `#ebf0f5`, grid-major `#d4dce8`, accent blue `#004add` (hover `#0036a3`, tint `#004add0d`), gold `#9a6700` (fill `#e0a100`), bad `#c2410c`, good `#15803d` (bg `#f3faf5`), locked bg `#f8fafc`. Root vars: text-primary `#14142b`, text-secondary `#5b5e70`, text-tertiary `#9294a6`, border `#e6e7ee`.

Layout and chrome:
- `.adv-wrap` max-width 1280px, padding 56px 40px 72px (24px 16px on mobile); content column `.adv-narrow` max 920px; two-up grid `repeat(2, 1fr)` with 20px gap.
- Page background is a blueprint graph paper: two stacked linear-gradient grids, 20px fine lines plus 100px major lines. A fixed 1px frame inset 20px with four 15px "registration mark" corner brackets (hidden on mobile).
- Title block: H1 left, a row of tiny stat groups right (label above, mono value below: "Stars 0 / 184", "Gold stars 0 / 31", "Next day in 06:51:59"), closed by a 2px solid ink rule.
- Modules are square-cornered (radius 0) 1px boxes with a header strip (12px 16px padding, 1px fine-grid divider). Active = accent border plus 1px accent ring; gold = gold border plus ring; dim = major-grid border.
- No sidebar. Nav is a single "< Calendar" ghost button; page navigation is the calendar itself (31 diamond markers on a tick-bar progress strip, then a weekday grid of day cards with small line-art thumbnails, an ASCII Christmas tree, and a "Star store" panel spending stars on cosmetics).
- Day page structure: Day N header with "Today" dot, title plus 2-line problem statement, then two modules side by side: "Part 1 Quiz" (a star per answer) and "Part 2 Build" (gold star, locked "Opens after part 1", "Tune the setup and run the sale. Pass every check").

Motion: CSS only. Easing `cubic-bezier(.16, 1, .3, 1)` (expo-out) everywhere; 150ms colour/border transitions, 200ms for border/background, 300ms `adv-rise` entrance (fade/translate) on stacked content; bar fills 120ms linear. `prefers-reduced-motion` sets `animation: none`.

Worth noting: very low chrome, mono used only for numbers; stat strip as header; game vocabulary (stars, gold) instead of progress percentages; grid paper doubles as a diagram-friendly canvas.

## 2. designed-to-scale.vercel.app, "System Design, an interactive course" (https://designed-to-scale.vercel.app/)

Stack: Vite SPA (React likely; single 792 KB bundle), hash routing (`#/latency-throughput/1`, `#/practice`, `#/blueprints`, `#/cheatsheets`). The diagrams are inline SVG (about 110 svg elements on the first lesson, zero canvas). No framer-motion, GSAP, d3, xyflow or Radix found in the bundle; animation is CSS transitions plus `requestAnimationFrame`. 14 interface languages including RTL (EN, ES, PT, FR, IT, DE, NL, PL, TR, ID, VI, EL, UA, RU, zh, JA, KO, HI, AR, FA, HE). Meta theme-colour `#f4ebe0`. Light and dark themes via CSS variables (`--paper`, `--ink` swap).

Fonts: JetBrains Mono only, variable 100-800, self-hosted woff2 (latin, latin-ext, cyrillic, greek, vietnamese) from `/assets/`. The whole UI is monospace.

Type scale (computed): body 13px / 18.2px (1.4) weight 400; H1 30px / 33.6px, weight 800, -0.45px tracking; H2 19px / 23.75px, weight 800, -0.19px. Frequent sizes in CSS: 11px (12 uses), 12px, 12.5px, 13px, 11.5px, 10.5px, 9.5px; nothing above 15px except headings.

Colour, light: paper `#f4ebe0`, sheet `#f9f2e8`, card `#f8f0e6`, ink `#1d1b18`, muted `#6f6961`, line `#ddd3c5` (soft `#e6ddd0`, strong `#c6bbac`), edge `#9a9da6`, rust `#d0683a`. Tone tiles with soft fills: green `#e8efd9`/`#cfe3b2`, violet `#ebe3f1`/`#e7ddf5`, orange `#fcdcbd`, mint `#dff0de`. Tone accents: amber `#e3ae3c`, blue `#5b9fe0`, green `#62d26f`, orange `#e8834d`, red `#ef6a61`, violet `#9d88e2`.
Colour, dark: paper `#0b0c11`, sheet `#111318`, card `#121419`, ink `#f2f3f5`, muted `#9699a3`, line `#23262d`, rust `#e8834d`.

Layout (1440 wide): fixed 46px top bar (logo, pill tabs Learn / Practice / Blueprints / Cheatsheets with the active tab green-filled with a hard shadow, search with Cmd-K hint, language, theme toggle, author credit). Lesson page is a three-column grid: 296px course tree | ~1000px stage | 376px step panel. Radius 8-12px (`--radius: 12px`), 1.16px borders.
- Left: collapsible course tree, 9 colour-coded folders ("01. Foundations ... 09. Whole Systems", 40 lessons, per-folder counts like 0/11), progress "0 / 40".
- Centre: breadcrumb "01. Foundations / Lesson 1 of 3", title, pills (10 min, Beginner, 10 steps), a row of live metric tiles (DNS LOOKUP, CONNECT, REQUEST + SERVER, DOWNLOAD, TOTAL, all "-" until played), Replay/Pause, an isometric illustrated scene, a legend (request / response / handshake), and a numbered 10-step stepper along the bottom.
- Right: "STEP 1 / 10" with a PROBLEM tag, short prose, a lilac "KEY IDEA" callout, Back / "Next: Find address" buttons, keyboard hints (arrows step, R replay, Space pause), and a "YOU'LL LEARN" checklist.
- Practice page ("Put it to work", 23 exercises): three-column card grid under category headers with icons: Fix the incident, Spot the weak point (click the part of the diagram that gives way), Do the math (numbers regenerate each round), Quick check. Each card: title, 2-line scenario, topic - level - minutes.

Notable details: "hard offset" pop shadow (`1.5px 2.5px 0` in ink) on the active pill and primary buttons, versus 1px inset highlight plus 1px soft shadow on cards (paper-and-ink look); steps are a state machine that the diagram, metrics and prose all follow; tone colour is per category and reused for folder icons, tiles and tags; results stored in the browser ("kept in this browser").

## 3. learn-arduino-red.vercel.app, "Learn Arduino" (https://learn-arduino-red.vercel.app/)

Stack: Vite SPA, lazy-loaded locale chunks (ar, de, el, es, fr, he, hi, id, it, ja, ko and more), plus a main chunk. Three.js: WebGLRenderer and PerspectiveCamera strings in the bundle (about 1.7 MB of JS across chunks); no framer-motion, GSAP, d3, xyflow or Radix found. Left-rail sections (anchors with href "#", routing method not determined): Home / Lessons / Components / Simulator / Settings. Meta theme-colour `#f6eddd`. Same author as site 2.

Fonts (self-hosted, `/assets/`, preloaded): Asap (variable width axis, 400-600) for body; Asap Semi Condensed (500-700) for headings and labels; JetBrains Mono (400-500) for code. Extra per-script fallbacks (CJK, Arabic, Devanagari, Hebrew) defined as variables.

Type scale (computed): body 16px, 400, colour `#4f535b`; H1 36.5px / 38px, 600, +4.745px tracking (about 0.13em) in caps ("LEARN ARDUINO"); H2 25px / 30px, 700, +1px tracking, caps. Common CSS sizes 13.5px, 15px, 14px, 14.5px, 13px; small caps labels with wide tracking ("EXPLORE - UNDERSTAND - BUILD", "DRAWING THE LESSONS - 2 / 16").

Colour: bg `#f6eddd`, bg-deep `#efe3d1`, card `#f9f2e5`, soft card `#faf4e9f7`, sidebar `#e9dcca`, code-bg `#f8f0e3`, line `#cec0ad` (soft `#e2d7c7`), trace `#d3bea3`, track `#e3d8ca`, ink `#4f535b`, muted `#696d74`, faint `#ada293`, navy `#18213d` (headings, icons), teal `#1aa3a1` (deep `#3f7f8e`, progress bar), syntax: keyword `#2a56a3`, function `#c0652d`, gutter `#aaa59d`.

Layout and chrome: full-viewport app, no page scroll. 62px icon rail on the left (collapsible), logo plus wordmark top-left, progress chip "BASICS 0/16" plus date/time top-right. Centre is a large isometric 3D Arduino board (drag/WASD pan, Q/E rotate, scroll zoom; control bar with undo/redo, zoom, info, signal-trace toggles) with callout cards connected by dashed leader lines to teal pin dots. Right panel: tabs OVERVIEW / PINOUT / EXAMPLE / SPECIFICATIONS, then a "TRY IT YOURSELF" code panel (line numbers, syntax colouring, fullscreen/copy/run buttons). Bottom: horizontal lesson carousel with product thumbnails ("1. MEET THE BOARD" ... 16 lessons). A loading splash draws a logo and teal progress bar over graph paper; page background is a faint circuit-trace pattern over a fine grid. Cards radius 9-12px, 0.98 opacity paper, small button radius 9px.

Motion: CSS keyframes (`value-in`, `fresh-in`, `chip-flash`, `held`, `fx-burst`, `fx-fade`, `fx-pop`, `spot`) and 150-300ms transitions on background/opacity/transform, with the 3D scene handled by Three.js; no animation library.

## 4. Typography from awesome-design-md

Repo: https://github.com/VoltAgent/awesome-design-md (cloned read-only; 134 DESIGN.md files; README describes DESIGN.md as a plain-text design-system doc for AI agents). Each file is at `design-md/<slug>/DESIGN.md`, published at `https://getdesign.md/<slug>/design-md`. Proprietary fonts are listed with the repo's own suggested open substitutes. These are third-party analyses of the sites, not the sites' own source.

| Site | Families (substitute) | Display | Body / UI | Weights, tracking | Mono | Colour approach |
|---|---|---|---|---|---|---|
| Linear (`linear.app`) | Linear Display + Linear Text (Inter 500/600/700) | 80/56/40/28px, 600, lh 1.05-1.2 | 16px/1.5, 14px, 12px caption, 13px eyebrow | tracking -3.0px at 80px, -0.05px at 16px; eyebrow +0.4px | Linear Mono, 13px, code and IDs only | Dark: canvas `#010102`, surfaces `#0f1011`-`#191a1b`, ink `#f7f8f8`, single indigo accent `#5e6ad2` |
| Vercel | Geist + Geist Mono (Inter, JetBrains Mono) | 48/32/24/20px, 600, lh 1.0-1.3 | 16px/24px, 14px/20px (-0.28px), 12px | 400/500/600 only, never 700; -2.4px at 48px | Geist Mono 12-13px for eyebrows and code | White/grey: ink `#171717`, body `#4d4d4d`, hairline `#ebebeb`, link blue `#0070f3`; mostly monochrome |
| Stripe | Sohne with `ss01` (Inter 300) | 56/48/32px, weight 300, lh 1.03-1.15 | 15-16px, weight 300, lh 1.4 | thin 300 as brand; -1.4px at 56px; `tnum` for money | none specified | White canvas, navy ink `#0d253d`, purple `#533afd`, dark brand `#1c1e54` |
| Supabase | Circular (Inter 500 or Geist) | 64/48/36/28px, 500, lh 1.1-1.2 | 16px/1.5, 18px lead/1.55, 13px | 500 across display; -1.92px at 64px | system mono, 14px | White and `#1c1c1c` night; green `#3ecf8e` accent; neutral greys `#171717`-`#b2b2b2` |
| Mintlify | Inter + Geist Mono | 72/56/48/36/28/22/18px, 600, lh 1.05-1.4 | 16px/1.5, 14px, 13px caption | -2px at 72px, 0 below 28px; 11px caps label +0.5px | Geist Mono 13-14px, also for types and props | Near-black `#0a0a0a`, white; green `#00d4a4` brand, small semantic set (blue tag, amber warn, red error) |
| Raycast | Inter with `calt kern liga ss03` | 64px 600; 56px 500; 24-18px 500 | 16px/1.6, 14px/1.6, 13px, 12px | positive tracking 0.1-0.4px (display 64px: 0) | none except inline code | Dark: canvas `#07080a`, surface `#0d0d0d`, ink `#f4f4f6`, mute `#9c9c9d` |
| Notion | Notion Sans, Inter-based (Inter) | 80/56/48/36/28/22px, 600, lh 1.05-1.3 | 16px/1.55, 14px/1.5 | -2px at 80px, 0 from 28px down | none | Light; purple `#5645d4`, navy `#0a1530`, plus orange `#dd5b00`, pink `#ff64c8`, link `#0075de` |
| Claude (Anthropic) | Copernicus serif (Tiempos/Cormorant) + StyreneB (Inter) | 64/48/36/28px serif, weight 400, lh 1.05-1.2 | 16px/1.55 sans, 14px | serif -1.5px at 64px; caps tag 12px +1.5px | JetBrains Mono 14px/1.6 | Warm cream `#faf9f5`, card `#efe9de`, ink `#141413`, coral `#cc785c`, hairline `#e6dfd8` |
| GitBook | General Sans (Manrope/Inter 500) | 45/38/32/24px, 500, lh 1.0-1.2 | 16px/1.5, 14px/1.6, 12-13px | single weight 500 throughout (400 only for labels); -2% tracking on headlines | Geist Mono uppercase eyebrows in orange | White, ink `#1c1917`, orange `#fe551b` used only for highlights, eyebrows and stats |

Patterns visible across the nine files: negative tracking scales with display size (about -2 to -4% at the top, 0 at body); body sits at 16px with line-height 1.5-1.6; 14px/12-13px for secondary and caption; mono appears for code and small technical labels in six of nine; five of nine use or recommend Inter as the open stand-in.

## Options to discuss (contrasting directions the references suggest)

1. Blueprint paper: Inter plus JetBrains Mono, cool white, graph-paper background with ruler frame, square 1px boxes and a single accent (devmaxx).
2. Warm paper and ink: cream background, all-mono UI with tone-coded categories and hard-offset shadows, light and dark themes (designed-to-scale).
3. Illustrated workbench: warm cream, condensed-caps headings, large central scene with callout cards, side rail and bottom carousel (learn-arduino).
4. Product-grade neutral: Inter or Geist with tight display tracking, 600 headings, near-monochrome plus one accent, dark-first (Linear, Vercel, Raycast, Mintlify).

## Homepages (NeetCode and similar)

Captured 2026-12-09, WebKit 1440x900 (Playwright 1.58.2; only WebKit is installed). Shots in `shots/home-<site>.png` (top) and `home-<site>-full.png` (full page); also `home-neetcourses*.png` and `home-neetcode-coursedetail.png`. Values are computed styles from the live pages.

"Nico" is most likely NeetCode (neetcode.io), the only one with a system-design course. Other plausible reads: Hello Interview (hellointerview.com, the other well-known system-design site), ByteByteGo, or Educative (Grokking System Design). Not captured.

### NeetCode (https://neetcode.io/, https://neetcode.io/courses)
- Nav: floating rounded bar, 1px border. Logo | Courses, Practice, Roadmap, Versus (NEW pill) | theme toggle, purple "Pro" button, "Sign In" ghost button. No pricing or blog link.
- Section order (page about 6,400px): 1 hero; 2 CTAs plus two stats; 3 "Trusted by engineers at" logo row (Google, Meta, Amazon, Microsoft, Netflix, OpenAI, Anthropic); 4 "Success Stories / Real results." testimonial cards (5, two rows); 5 "Learning Path / The roadmap." tree with a "Expand roadmap" button; 6 "Courses." grouped cards; 7 CTA panel "Start Practicing for Free" (tick list, NeetCode 150 progress preview, Discord button); 8 founder note "Hi, I'm Navi" with photo; 9 footer.
- Hero: left column, mono pill "Trusted by 1M+ Engineers", "A better way to" over a huge "Prepare." with an accent-coloured full stop. h1 is Geist 112px/700, tight tracking. Sub-copy is 16px grey, one line of proof. Right column is a live roadmap tree (Arrays, Two Pointers, Stack, Linked List, Binary Search, Sliding Window, Trees, Tries, Heap, Backtracking), each node a purple-tinted box with a green progress bar. Elbow connectors link the nodes.
- CTAs: filled purple "Get Pro" plus ghost "Start Free". Stats beneath: "1M+ Engineers prepared", "1,000+ Practice problems & Video Explanations" (about 28px bold number, 14px grey label, divider between).
- Section headings: Geist 48px/700 with a purple full stop ("Real results.", "The roadmap.", "Courses."); small mono eyebrow above. The page title uses "Courses." at 32px.
- Colour: near-black charcoal background (oklch 0.23, hue 308, so faintly violet), off-white text (oklch 0.967), one accent: indigo/purple, plus green for progress and "FREE", amber for Medium and red for Hard. Light theme toggle exists. Body is the system UI font; only headings use Geist; labels are mono (about 11px).
- Courses page (/courses): left rail with "Courses" and "Lessons". Courses grouped by track: Data Structures & Algorithms, System Design, Python, Full Stack Development, Object Oriented Design. Each group has a 20px/600 heading, a hairline rule, a mono "2 courses" count on the right, and a one-line description. Cards are about 280px wide, laid out 2 to 3 across (left aligned, not stretched).
- Course card anatomy: 16:9 illustrated cover (gradient with a black-label title and a diagram) on top; below it a 15px/600 title, 13px grey two-line blurb, then a footer row with clock icon, "25 hours" in mono and a difficulty pill (Medium amber, Hard red, Easy green). Rounded corners about 12px, 1px border, no shadow.
- Home courses block repeats the cards, with grey placeholders until the covers load.
- Opening a card goes to /courses/system-design-interview/0, the first lesson, not a chapter index. Breadcrumb "Courses > System Design Interview". A left panel shows "PROGRESS 0 / 10" with a bar, then collapsible chapters (Background, Interview Questions), each lesson numbered with a duration (17m, 29m) and a green "FREE" pill on previews. The main area is the video, then "Mark Complete" with previous/next arrows and a star rating. Only free lessons are marked; no lock icons were seen while logged out.
- Motion: not measured (static captures); no motion was visible in the stills.
- Footer: four columns (Links, Socials, Contact, Legal) plus copyright. Small and plain.

### Hello Interview (https://www.hellointerview.com/)
- Order: teal promo bar ("Up to 25% off Premium"); nav (Learn, Practice, Community, Pricing | Get Premium, Sign Up / In); centred hero; "Learn at your own pace, it's free" panel with tabs (Learning Tracks, Company Guides) over track cards (System Design, Coding, Low-Level Design, ML System Design, Behavioral, AI Enabled Coding); "See how others passed" quote cards (company, level, quote, Read more); pricing ($47, $89, $299); FAQ.
- Hero: centred, 64px/700 two lines, second line in teal with a soft glow. A 16px grey sub-line ("loved by 250,000+ software engineers"), two buttons (outlined "Buy Premium", dark filled "Start With System Design" with arrow) and "Start free. Go deep when you're ready." Floating company logos (Google, Meta, Amazon, Uber, Netflix, OpenAI) sit in circles either side, over a dot grid.
- Light theme: white, ink rgb(22,28,36), teal rgb(41,154,141), tinted panel for the tracks. Font is a custom "primaryFont" (looks like Open Sans), 33px for section headings. Pricing figures are teal 40px.

### Boot.dev (https://www.boot.dev/)
- Dark navy with a cracked-stone texture, fantasy-game styling. Order: slim top links (For Business, For Schools, Sign In); logo; h1 "Learn to code, but for real." (Arcuata display serif, 48px/800); 20px sub; gold "WRITE SOME CODE" button with glow and "(it takes 2 minutes)"; avatar stack and "Join 1,408,125 students" with logo row (Google, HashiCorp, Stripe, Microsoft); then 36px sections: "Pick a Learning Path" (Backend, DevOps, Data Analyst), "Meet Boots" (AI mentor), community, career path (12 months), pay data, practice, instructors, FAQ, footer with Platform and Languages columns. Page is about 12,300px.
- Colour: navy rgb(37,41,54), text rgb(215,222,230), gold accent. Body DM Sans 16px. Gamified tone (a mascot, "Boots", is named in the headings); XP and ranks not checked.

### roadmap.sh (https://roadmap.sh/)
- No marketing hero. App-shell: left sidebar (Home, Roadmaps, AI Tutor, Courses, Videos, Projects, Guides, Newsletters), yellow "Roadmap Pro" box. Main: gradient h1 "Developer Roadmaps" (48px/700), a grey line, tabs (Roadmaps, Courses NEW, Project Ideas), then "Role-based" (31) as a 3-column grid of plain text tiles with a bookmark icon, the first tile a purple "Learn with AI". Then Skill-based, Best Practices, Guides. Tiles are about 307x54px, 1px border, 15px text. Navy rgb(~10,15,30) background.

### Patterns shared by at least three of the four
- One-line proof (a user count, 1M+, 250,000+, 1,408,125) beside the primary CTA, then a company-logo row.
- A free entry path in the hero CTA pair (Start Free, Start With System Design, Write Some Code).
- Content grouped by track, with a count per group; cards with a cover, title, blurb and a duration or level.
- Free preview marked with a small "FREE" pill, not a lock; the paywall sits on the course sidebar and pricing.
- Course opens straight into a two-pane reader: collapsible chapter list with progress on the left, content on the right.
- Single accent, one display face for headings and body text in a neutral sans.
