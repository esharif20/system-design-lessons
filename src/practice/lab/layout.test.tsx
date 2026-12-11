// @vitest-environment node
// jsdom has no layout, so this renders /labs to HTML, compiles the real stylesheet for it and asks a
// headless Chrome where each lab's controls, stage and tiles land (the pattern of
// src/scenario/layout.test.tsx). GH-90: at a medium desktop width the controls ran under the stage
// and the tiles ran off the right edge.
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "tailwindcss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import LabsPage from "@/app/labs/page";

const CHROME = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p): p is string => !!p && existsSync(p));

async function stylesheet(html: string) {
  const require = createRequire(import.meta.url);
  const compiler = await compile(readFileSync("app/globals.css", "utf8"), {
    loadStylesheet: async (id, base) => {
      const path = id === "tailwindcss" ? require.resolve("tailwindcss/index.css") : join(base, id);
      return { path, base, content: readFileSync(path, "utf8") };
    },
  });
  const classes = [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].replaceAll("&amp;", "&").replaceAll("&gt;", ">").split(/\s+/));
  return compiler.build(classes);
}

// Runs in the page: every lab's controls, stage and tiles, plus how wide the document grew.
const MEASURE = `
  document.querySelectorAll("details").forEach((d) => (d.open = true));
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const labs = [...document.querySelectorAll("[data-lab]")].map((lab) => ({
    name: lab.dataset.lab,
    lab: box(lab),
    controls: lab.querySelector("[data-lab-controls]") && box(lab.querySelector("[data-lab-controls]")),
    controlKids: [...(lab.querySelector("[data-lab-controls]")?.querySelectorAll("button,input,[role=spinbutton],dd") ?? [])].map(box),
    stage: lab.querySelector("[data-lab-stage]") && box(lab.querySelector("[data-lab-stage]")),
    tiles: [...lab.querySelectorAll("[data-lab-tiles] > *")].map(box),
  }));
  parent.postMessage(JSON.stringify({ vw: innerWidth, scroll: document.documentElement.scrollWidth, labs }), "*");
`;
// Headless Chrome will not open a window narrower than 500 px, so the page is measured inside an
// iframe of the exact width and hands its numbers out to the frame around it.
const OUTER = `addEventListener("message", (e) => { const out = document.createElement("pre"); out.id = "measure"; out.textContent = e.data; document.body.append(out); });`;

type Box = { l: number; r: number; t: number; b: number };
type Measured = { vw: number; scroll: number; labs: { name: string; lab: Box; controls: Box | null; controlKids: Box[]; stage: Box | null; tiles: Box[] }[] };

const overlaps = (a: Box, b: Box) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

describe.skipIf(!CHROME)("labs layout", () => {
  let dir: string;
  beforeAll(() => { dir = mkdtempSync(join(tmpdir(), "labs-layout-")); });
  afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

  async function measure(width: number): Promise<Measured> {
    const html = renderToStaticMarkup(<LabsPage />);
    const file = join(dir, `labs-${width}.html`);
    writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${await stylesheet(html)}</style><body>${html}<script>${MEASURE}</script>`);
    const outer = join(dir, `outer-${width}.html`);
    writeFileSync(outer, `<!doctype html><body style="margin:0"><script>${OUTER}</script><iframe src="labs-${width}.html" width="${width}" height="1200" style="border:0;display:block"></iframe>`);
    const { stdout } = await promisify(execFile)(CHROME!, ["--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", `--user-data-dir=${join(dir, `p-${width}`)}`, `--window-size=${Math.max(width, 500)},1300`, "--virtual-time-budget=5000", "--dump-dom", `file://${outer}`], { timeout: 60_000, maxBuffer: 20_000_000 }).catch((e: { stdout?: string }) => {
      if (e.stdout?.includes('<pre id="measure">')) return { stdout: e.stdout };
      throw e;
    });
    return JSON.parse(/<pre id="measure">([^<]*)<\/pre>/.exec(stdout)![1]);
  }

  for (const width of [390, 1024, 1180, 1280, 1440, 1920]) {
    it(`holds at ${width}`, { retry: 1, timeout: 90_000 }, async () => {
      const m = await measure(width);
      expect(m.vw).toBe(width);
      expect(m.scroll, "no horizontal overflow").toBeLessThanOrEqual(width);
      expect(m.labs.length).toBeGreaterThan(0);
      for (const lab of m.labs) {
        const { controls, stage } = lab;
        if (!controls || !stage) continue;
        expect(overlaps(controls, stage), `${lab.name}: controls overlap the stage`).toBe(false);
        // A control that spills out of its column lands on the stage even when the columns don't overlap.
        for (const k of lab.controlKids) {
          expect(k.r, `${lab.name}: a control runs past its column`).toBeLessThanOrEqual(controls.r + 0.5);
          expect(overlaps(k, stage), `${lab.name}: a control lies on the stage`).toBe(false);
        }
        for (const t of lab.tiles) {
          expect(t.l, `${lab.name}: tile left`).toBeGreaterThanOrEqual(lab.lab.l - 0.5);
          expect(t.r, `${lab.name}: a tile runs off`).toBeLessThanOrEqual(Math.min(stage.r, lab.lab.r) + 0.5);
        }
      }
    });
  }
});
