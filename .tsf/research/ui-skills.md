# UI and design skills: what the owner's repos hold and what is now installed

Clones: /private/tmp/claude-501/s/463401490726/scratchpad/repos/<owner>_<repo>. Nothing was executed; contents read and grepped only.
Backups of every replaced skill: /private/tmp/claude-501/s/463401490726/scratchpad/bak/<name>.bak.
Install pattern used: copy to ~/.agents/skills/<name>, symlink ~/.claude/skills/<name> -> ../../.agents/skills/<name>.
Note: the old better-ui, better-layout, better-interface, interface-review and impeccable were real directories in ~/.claude/skills, not symlinks. They are now symlinks like the rest. awesome-design-md skipped as instructed.

## pbakaus/impeccable (Apache-2.0)
One large skill, `impeccable` (design, critique, audit, polish, animate, live in-browser iteration), with a reference/ folder and a node CLI in scripts/. Upstream is 4.13.1; the installed copy was 4.8.0 (older). UPDATED, old copy backed up. Its scripts only talk to localhost (live-browser mode) and I found no external network calls, package installs or config changes in its SKILL.md or scripts. Serves every screen: critique and polish for the chapter explainer and results views. Warning: it ships a hook definition (plugin/hooks/hooks.json) and five sub-agent files. I did not install those; only the skill dir was copied. Its `live` mode runs a local server, so use it deliberately.

## juliobsz/skills (MIT)
Two skills, `jury` (score a site from screenshots, axe, web vitals, then a blind critic) and `awwwards` (build an award-style site from one prompt, heavy on GSAP, Lenis, WebGL). Neither was installed. NOT INSTALLED, because both tell the agent to run `npm i -D playwright axe-core`, `npx playwright install chromium`, and (jury) fetch axe-core from a CDN with a hash check. That breaks the no-package-install rule. `awwwards` also pushes a showpiece look and a one-prompt build that fights a calm learning site. `jury` could be useful later for a final visual audit if the owner approves the Playwright install.

## morluto/rea (not a UI repo)
A reverse-engineering toolkit; its skills are rea-* and reverse-engineer-anything. Nothing relevant to the learning site. NOT INSTALLED.

## DavidHDev/react-bits (MIT + Commons Clause)
Component library, not a skill: 215+ animated React components in five groups (Text Animations 33, Animations 38, Components 48, Micro 34, Backgrounds 63), each in JS or TS, CSS or Tailwind. Consumed by copy-paste from reactbits.dev, by the shadcn CLI or jsrepo (the repo has a jsrepo.config.ts that builds a shadcn-style registry named @react-bits), or via their MCP server. Licence: MIT plus Commons Clause, so free to use inside an app, website or product, but you may not sell the components themselves. Fine for this site. Pro tier is paid and not needed.
Fits our screens:
- Book page: SplitText or BlurText for the title, ScrollReveal for the chapter list, a subtle background (DotGrid, Aurora) behind the header only.
- Chapter explainer: ScrollReveal, CountUp for figures, ShinyText for key terms. Keep text effects off body copy.
- Scenario and whiteboard: none. Excalidraw needs a calm canvas.
- Simulator histograms: CountUp for the headline numbers; Micro components for toggles and indicators.
- Reference reveal: DecryptedText, ScrambledText or a Stepper-style reveal for the unveil moment.
Many backgrounds are WebGL shaders (Aurora, Galaxy, Hyperspeed): heavy, so use at most one per page and respect prefers-reduced-motion. Pull individual components through the shadcn registry, not the whole repo.

## oil-oil/oil-motion (MIT)
Skill `oil-motion`: turns AI-generated video or frames into scroll or pointer-driven web animation. Written in Chinese. NOT INSTALLED. It needs `pip install` (Pillow and others), ffmpeg, and calls the ZenMux image and video API with an API key stored in the system keychain. That is a paid external service and a package install. Also wrong fit: our diagrams are interactive vector and Excalidraw content, not baked video.

## greensock/GSAP (library, standard no-charge licence)
The GSAP library source (v3.15.1) with no SKILL.md files. GSAP is free including SplitText and ScrollTrigger. The gsap-core, gsap-react, gsap-scrolltrigger, gsap-timeline, gsap-frameworks and gsap-plugins skills you already have cover usage; none came from this repo, so there is nothing to install or compare. Serves chapter-explainer diagram animation (timelines driven by scroll or step) and the reference reveal. Add the `gsap` and `@gsap/react` npm packages in the app, not from this clone.

## jakubkrehel/skills (MIT)
17 skills. Installed copies of better-ui, better-layout, better-interface and interface-review were older: upstream split motion out into a new `better-motion` skill and changed wording and cross-references. Status:
- UPDATED (old backed up): better-ui, better-layout, better-interface, interface-review.
- NEWLY INSTALLED: better-motion, better-typography, better-colors, better-accessibility, better-writing, variant (several versions of a component to pick from), state-machine (render every state on a throwaway page: loading, empty, error, solved), break (stress a component under every scenario).
- NOT INSTALLED: afk (builds autonomously while you are away), upskill (reads past sessions and proposes hooks and automations that alter config), explain-interface (curls live pages), viewport-audit (node sweep scripts, expects a browser tool), build-design (Figma or image to code; no design file here). Report only; install on request.
Installed ones are markdown plus an agents/openai.yaml, no scripts or network calls. Serves every screen; better-typography and better-layout for the book page and explainer, state-machine for the scenario and results screens, better-motion for the reveal.

## mattpocock/skills (MIT)
Checked for a UI grilling skill. There is none. `grill-me` just calls `grilling`, which is generic and text-only. The closest UI items are `prototype` (its UI.md builds throwaway UI variants to answer a design question; already installed) and `to-questionnaire`. Installed `grilling` and `to-questionnaire` match upstream except two small wording edits in grilling (upstream has a slightly longer "facts" sentence and "every fact looked up"); not updated since out of scope. Suggested way to get a UI grill: run `grilling`, then `prototype` UI mode, then `variant`.

## Recommended skills per job
- Typography and layout: better-typography, better-layout, better-colors, design-taste-frontend.
- Components and polish: shadcn, better-ui, impeccable (polish, audit), react-bits (copy individual pieces only).
- Motion: better-motion, gsap-core, gsap-react, gsap-timeline, gsap-scrolltrigger, choreograph, emil-design-eng.
- States and flows: state-machine (scenario, results, reveal), variant (compare layouts), break.
- Accessibility and copy: better-accessibility, better-writing.
- Review: better-interface for a whole screen, interface-review for a branch or PR, impeccable critique.
- Design interview: grilling then prototype (UI mode).
- Held back pending approval: jury (needs Playwright install), oil-motion (paid API), awwwards, afk, upskill, viewport-audit.
