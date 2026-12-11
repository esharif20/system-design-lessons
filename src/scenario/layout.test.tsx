// @vitest-environment node
// jsdom has no layout, so this renders the flow to HTML, compiles the real stylesheet for it and
// asks a headless Chrome where the content ends up.
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "tailwindcss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { createScenarioApi } from "./api";
import { ClarifyPanel } from "./ClarifyPanel";
import { EstimatePanel } from "./EstimatePanel";
import { FlowPanes, ScenarioShell } from "./ScenarioShell";
import { toView } from "./view";

// GitHub's Ubuntu runners ship google-chrome; CHROME_PATH covers anywhere else.
const CHROME = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p): p is string => !!p && existsSync(p));

const scenario = toView(loadScenario("ddia-1e.1.home-timeline"));
const api = createScenarioApi();
const steps = {
  brief: <ScenarioShell scenario={scenario} />,
  clarify: <FlowPanes scenario={scenario} step="clarify" task={<ClarifyPanel api={api} scenarioId={scenario.id} sessionId={null} onSession={() => {}} />} />,
  estimate: <FlowPanes scenario={scenario} step="estimate" task={<EstimatePanel api={api} scenario={scenario} values={{}} onValues={() => {}} />} />,
};

async function stylesheet(html: string) {
  const require = createRequire(import.meta.url);
  const compiler = await compile(readFileSync("app/globals.css", "utf8"), {
    loadStylesheet: async (id, base) => {
      const path = id === "tailwindcss" ? require.resolve("tailwindcss/index.css") : join(base, id);
      return { path, base, content: readFileSync(path, "utf8") };
    },
  });
  const classes = [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].replaceAll("&amp;", "&").replaceAll("&gt;", ">").split(/\s+/));
  return compiler.build(classes) + readFileSync("src/scene/scene.css", "utf8");
}

// Runs in the page. "empty" is the width of a pane's content box that nothing visible reaches.
const MEASURE = `
  document.querySelectorAll("details").forEach((d) => (d.open = true));
  const content = (pane) => {
    let min = Infinity, max = -Infinity;
    const add = (b) => { if (b.width > 1 && b.height > 1) { min = Math.min(min, b.left); max = Math.max(max, b.right); } };
    const walk = document.createTreeWalker(pane, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const r = document.createRange(); r.selectNodeContents(walk.currentNode); [...r.getClientRects()].forEach(add); }
    pane.querySelectorAll("input,button,figure>div").forEach((e) => add(e.getBoundingClientRect()));
    return [min, max];
  };
  const panes = [...document.querySelectorAll("[data-pane]")].map((p) => {
    const r = p.getBoundingClientRect(), s = getComputedStyle(p), [min, max] = content(p);
    return { name: p.dataset.pane, left: r.left, right: r.right, empty: Math.max(0, min - r.left - parseFloat(s.paddingLeft)) + Math.max(0, r.right - parseFloat(s.paddingRight) - max) };
  });
  const line = document.querySelector("[data-pane=brief] [data-brief-body] p, [data-pane=brief] p:not(:first-child), [data-pane=brief] details p");
  const timer = document.querySelector('[aria-label="Time left"]');
  const out = document.createElement("pre");
  out.id = "measure";
  out.textContent = JSON.stringify({ vw: innerWidth, panes, measureCh: line.getBoundingClientRect().width / parseFloat(getComputedStyle(line).fontSize), timerRight: timer && timer.getBoundingClientRect().right });
  document.body.append(out);
`;

type Measured = { vw: number; measureCh: number; timerRight: number | null; panes: { name: string; left: number; right: number; empty: number }[] };

describe.skipIf(!CHROME)("scenario flow layout", () => {
  let dir: string;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "flow-layout-")); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  async function measure(step: keyof typeof steps, width: number): Promise<Measured> {
    const html = renderToStaticMarkup(steps[step]);
    const file = join(dir, `${step}-${width}.html`);
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${await stylesheet(html)}</style><body>${html}<script>${MEASURE}</script>`);
    // Chrome sometimes dies in teardown ("Teardown watchdog expired") after dumping the DOM; the
    // measurement is in stdout either way, so only a run without one fails.
    const { stdout } = await promisify(execFile)(CHROME!, ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", `--user-data-dir=${join(dir, `p-${step}-${width}`)}`, `--window-size=${width},1200`, "--dump-dom", `file://${file}`], { timeout: 60_000, maxBuffer: 20_000_000 }).catch((e: { stdout?: string }) => {
      if (e.stdout?.includes('<pre id="measure">')) return { stdout: e.stdout };
      throw e;
    });
    return JSON.parse(/<pre id="measure">([^<]*)<\/pre>/.exec(stdout)![1]);
  }

  for (const width of [1280, 1440, 1920, 2560]) {
    for (const step of Object.keys(steps) as (keyof typeof steps)[]) {
      // One retry: a cold headless Chrome sometimes dies in teardown on a busy machine after dumping the DOM.
      it(`${step} fills the width at ${width}`, { retry: 1, timeout: 90_000 }, async () => {
        const m = await measure(step, width);
        expect(m.vw).toBe(width);
        expect(m.panes.map((p) => p.name)).toEqual(["brief", "work"]);
        const edge = Math.min(40, Math.max(16, width * 0.025));
        expect(m.panes[0].left).toBeCloseTo(edge, 0);
        expect(m.panes[1].right).toBeCloseTo(width - edge, 0);
        for (const p of m.panes) expect(p.empty / width, p.name).toBeLessThanOrEqual(0.1);
        // The brief's line stays a readable measure (IBM Plex averages about half an em a character, so 37em is at most 75).
        expect(m.measureCh).toBeLessThanOrEqual(37);
        if (m.timerRight !== null) expect(m.timerRight).toBeCloseTo(width - edge, 0);
      }); // timeout: a cold headless Chrome launch on a busy CI runner can pass 30 s
    }
  }
});
