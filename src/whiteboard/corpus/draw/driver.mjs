// Draws one corpus drawing in the real board and exports the board's own saved scene.
import { open, scene, BASE } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const W = (ms) => new Promise((r) => setTimeout(r, ms));
const ENTRY = {
  'slice.video-streaming.play-position': { url: '/practice/slices/video-streaming/play-position?mode=build', key: 'sdm:scenario:slice.video-streaming.play-position.senior:build' },
  'slice.ticketing.event-page': { url: '/practice/slices/ticketing/event-page?mode=build', key: 'sdm:scenario:slice.ticketing.event-page.senior:build' },
  'slice.ride-hailing.stadium-requests': { url: '/practice/slices/ride-hailing/stadium-requests?mode=build', key: 'sdm:scenario:slice.ride-hailing.stadium-requests.senior:build' },
  'one-database-melts': { url: '/practice/one-database-melts', key: 'sdm:scenario:problem:one-database-melts' },
  'cache-goes-down': { url: '/practice/cache-goes-down', key: 'sdm:scenario:problem:cache-goes-down' },
  'burst-you-cannot-absorb': { url: '/practice/burst-you-cannot-absorb', key: 'sdm:scenario:problem:burst-you-cannot-absorb' },
  'ddia-1e.1.home-timeline': { url: '/books/ddia-1e/ch01/home-timeline', key: 'sdm:scenario:ddia-1e.1.home-timeline', flow: 2 },
};
const PALETTE = { client: 'Client', load_balancer: 'Load balancer', app_server: 'App server', cache: 'Cache', database: 'Database', queue: 'Queue', worker: 'Worker', rate_limiter: 'Rate limiter', cdn: 'CDN', api_gateway: 'API gateway' };

export async function draw(spec, outDir) {
  const entry = ENTRY[spec.board ?? spec.scenario];
  const { b, p } = await open();
  const errors = [];
  const warnings = [];
  p.on('pageerror', (e) => errors.push(e.message));
  try {
    await p.goto(BASE + entry.url, { waitUntil: 'load', timeout: 90000 });
    if (entry.flow) {
      await p.getByRole('button', { name: 'Start the clock' }).click({ timeout: 60000 });
      for (let i = 0; i < entry.flow; i++) { await p.getByRole('button', { name: /^Continue to/ }).click(); await W(800); }
    }
    await p.waitForSelector('canvas.interactive', { timeout: 60000 });
    await W(1500);
    const canvas = p.locator('canvas.interactive');
    const cb = await canvas.boundingBox();
    const live = async () => { await W(700); return scene(p, entry.key); };
    // Calibrate scene -> screen with two dropped components, then remove them.
    const drop = async (type, x, y) => {
      await p.getByRole('button', { name: PALETTE[type], exact: true }).first().dragTo(canvas, { targetPosition: { x, y }, force: true, timeout: 10000 });
    };
    // Problem boards fit the start design to the window, which can zoom far in: draw at 100%.
    { const c = await canvas.boundingBox(); await p.mouse.click(c.x + 30, c.y + c.height - 160); await p.keyboard.press('Shift+0'); await W(400); }
    let before = new Set((await live()).map((e) => e.id));
    const pts = [[260, 260], [760, 560]];
    const sc = [];
    for (const [x, y] of pts) {
      await drop('client', x, y); // every palette has a client
      const els = await live();
      const o = els.find((e) => !before.has(e.id) && e.customData?.sdmPart?.outline);
      sc.push([o.x + o.width / 2, o.y + o.height / 2]);
      before = new Set(els.map((e) => e.id));
    }
    const z = (pts[1][0] - pts[0][0]) / (sc[1][0] - sc[0][0]);
    const ox = pts[0][0] - sc[0][0] * z, oy = pts[0][1] - sc[0][1] * z;
    for (const [x, y] of pts) { await p.mouse.click(cb.x + x, cb.y + y); await W(200); await p.keyboard.press('Delete'); await W(200); }
    await p.keyboard.press('Escape');
    // scene -> page
    const S = (x, y) => [cb.x + ox + x * z, cb.y + oy + y * z];
    // Spec coordinates are measured from the top-left of what the board shows, so a scrolled board
    // draws in view: P turns them into scene coordinates.
    const org = [-ox / z, -oy / z];
    const P = (x, y) => [org[0] + x, org[1] + y];
    const els0 = await live();
    const ids = {}; // spec key -> element id
    const bboxes = {}; // spec key -> scene box
    let known = new Set((await live()).map((e) => e.id));
    const fresh = async () => { const els = await live(); const n = els.filter((e) => !known.has(e.id)); known = new Set(els.map((e) => e.id)); return { els, n }; };
    // A start element (problems) found by its label.
    const byLabel = (els, label) => {
      const t = els.find((e) => e.type === 'text' && e.text.replace(/\s+/g, ' ') === label && e.containerId);
      return t && els.find((e) => e.id === t.containerId);
    };
    for (const k of Object.keys(spec.start ?? {})) {
      const m = byLabel(els0, spec.start[k]);
      if (!m) throw new Error('start element not found: ' + spec.start[k]);
      ids[k] = m.id;
      const o = els0.find((e) => e.customData?.sdmPart?.outline && e.customData.sdmPart.of === m.customData?.sdm?.id) ?? m;
      bboxes[k] = { x: o.x, y: o.y, w: o.width, h: o.height };
    }
    for (const k of Object.keys(spec.startEdges ?? {})) {
      const a = els0.find((e) => e.type === 'arrow' && e.customData?.sdm?.id === spec.startEdges[k]);
      if (!a) throw new Error('start arrow not found: ' + spec.startEdges[k]);
      ids[k] = a.id;
    }
    const typeText = async (t) => { await p.keyboard.press('Meta+a'); await p.keyboard.type(t); await W(150); await p.keyboard.press('Escape'); await W(250); };
    // A kit label is bound text inside the main shape, not always at its centre (the queue's sits low).
    const labelPt = (els, m) => { const t = els.find((e) => e.type === 'text' && e.containerId === m.id); const q = t ?? m; return [q.x + q.width / 2, q.y + q.height / 2]; };
    const mid = (k) => { const q = bboxes[k]; return [q.x + q.w / 2, q.y + q.h / 2]; };
    const drag = async (a, c, steps = 12) => {
      await p.mouse.move(...S(...a)); await p.mouse.down();
      await p.mouse.move(...S((a[0] + c[0]) / 2, (a[1] + c[1]) / 2), { steps });
      await p.mouse.move(...S(...c), { steps }); await p.mouse.up(); await W(250);
    };
    // Focus goes to the inspector's sliders after tuning, so a tool key there would move a slider.
    // An empty corner of the canvas takes the focus back first.
    const blank = async () => { const c = await canvas.boundingBox(); await p.mouse.click(c.x + 30, c.y + c.height - 160); await W(150); };
    const TOOLS = { a: 'Arrow', l: 'Line', r: 'Rectangle', t: 'Text', v: 'Selection' };
    const tool = async (key) => {
      await p.keyboard.press('Escape'); await blank();
      if (TOOLS[key]) await p.locator(`input[aria-label="${TOOLS[key]}"]`).first().click({ force: true });
      else await p.keyboard.press(key);
      await W(200);
    };
    const relabelAt = async (pt, text) => {
      await p.mouse.dblclick(...S(...pt)); await W(350);
      if (!(await p.locator('textarea.excalidraw-wysiwyg').count())) { await p.mouse.dblclick(...S(...pt)); await W(350); }
      if (!(await p.locator('textarea.excalidraw-wysiwyg').count())) throw new Error('no text editor at ' + pt);
      await typeText(text);
    };
    // The point where the segment from a's centre to b's centre leaves box k, pulled inward by `inset`.
    const edgePoint = (k, toward, inset) => {
      const [cx, cy] = mid(k); const q = bboxes[k];
      const dx = toward[0] - cx, dy = toward[1] - cy;
      const t = Math.min(Math.abs((q.w / 2) / (dx || 1e-9)), Math.abs((q.h / 2) / (dy || 1e-9)));
      const len = Math.hypot(dx, dy) || 1;
      const s = Math.max(0, t - inset / len);
      return [cx + dx * s, cy + dy * s];
    };
    if (spec.clear) {
      await blank(); await tool('v');
      await p.keyboard.press('Meta+a'); await W(200); await p.keyboard.press('Delete');
    }
    known = new Set((await live()).map((e) => e.id));
    for (const op of spec.ops) {
      try { await doOp(op); } catch (e) { await p.screenshot({ path: process.env.CORPUS_FAIL_PNG ?? 'fail.png' }); throw new Error(`op ${op.k} ${op.key}: ${e.message.split('\n')[0]}`); }
    }
    async function doOp(op) {
      if (op.k === 'kit') {
        await p.keyboard.press('Escape');
        await drop(op.type, ...S(...P(...op.at)).map((v, i) => v - (i ? cb.y : cb.x)));
        const { n } = await fresh();
        const m = n.find((e) => e.customData?.sdm);
        const o = n.find((e) => e.customData?.sdmPart?.outline);
        ids[op.key] = m.id; bboxes[op.key] = { x: o.x, y: o.y, w: o.width, h: o.height };
        if (op.label) await relabelAt(labelPt(n, m), op.label);
        if (op.params) await setParams(op.key, op.params);
      } else if (op.k === 'relabel') {
        const els = await live(); const m = els.find((e) => e.id === ids[op.key]);
        await relabelAt(labelPt(els, m), op.label);
      } else if (op.k === 'params') {
        await setParams(op.key, op.params);
      } else if (op.k === 'rect' || op.k === 'ellipse' || op.k === 'diamond') {
        const [x, y] = P(op.at[0], op.at[1]), [w, h] = op.at.slice(2);
        await tool({ rect: 'r', ellipse: 'o', diamond: 'd' }[op.k]);
        await drag([x, y], [x + w, y + h]);
        const { n } = await fresh();
        const r = n.find((e) => e.type === { rect: 'rectangle', ellipse: 'ellipse', diamond: 'diamond' }[op.k]);
        ids[op.key] = r.id; bboxes[op.key] = { x, y, w, h };
        await p.keyboard.press('Escape');
        if (op.label) { await relabelAt([x + w / 2, y + h / 2], op.label); await fresh(); }
      } else if (op.k === 'text') {
        await tool('t');
        await p.mouse.click(...S(...P(...op.at))); await W(300);
        await p.keyboard.type(op.text); await W(150); await p.keyboard.press('Escape'); await W(250);
        const { n } = await fresh();
        ids[op.key] = n.find((e) => e.type === 'text')?.id;
      } else if (op.k === 'frame') {
        const [x, y] = P(op.at[0], op.at[1]), [w, h] = op.at.slice(2);
        await tool('f');
        await drag([x, y], [x + w, y + h]);
        const { n } = await fresh();
        ids[op.key] = n.find((e) => e.type === 'frame')?.id ?? n[0]?.id;
        await p.keyboard.press('Escape');
      } else if (op.k === 'arrow' || op.k === 'line') {
        const A = typeof op.from === 'string' ? null : op.from, B = typeof op.to === 'string' ? null : op.to;
        const fromPt = A ?? mid(op.from), toPt = B ?? mid(op.to);
        const off = op.offset ?? [0, 0];
        let a = A ?? edgePoint(op.from, toPt, 14), c = B ?? edgePoint(op.to, fromPt, op.short ?? 14);
        if (op.short) c = edgePoint(op.to, fromPt, -op.short); // a near miss: stops short of the box
        a = [a[0] + off[0], a[1] + off[1]]; c = [c[0] + off[0], c[1] + off[1]];
        await tool(op.k === 'arrow' ? 'a' : 'l');
        await drag(a, c);
        await p.keyboard.press('Escape'); await W(150);
        const { n } = await fresh();
        const ar = n.find((e) => e.type === (op.k === 'arrow' ? 'arrow' : 'line'));
        if (!ar) throw new Error('no ' + op.k + ' for ' + op.key);
        ids[op.key] = ar.id;
        if (op.label) {
          await tool('v');
          await relabelAt([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], op.label);
          await fresh();
        }
      } else if (op.k === 'dup') {
        // Copies: select the box and duplicate it with the board's own shortcut.
        await tool('v');
        const q = bboxes[op.of];
        await p.mouse.click(...S(q.x + 6, q.y + 6)); await W(250);
        await p.keyboard.press('Meta+d'); await W(300);
        await p.keyboard.press('Escape');
        const { n } = await fresh();
        const r = n.find((e) => e.type !== 'text' && !e.containerId);
        ids[op.key] = r.id; bboxes[op.key] = { x: r.x, y: r.y, w: r.width, h: r.height };
      } else if (op.k === 'labelArrow') {
        await tool('v');
        const a = (await live()).find((e) => e.id === ids[op.key]);
        const p0 = a.points[0], pn = a.points[a.points.length - 1];
        await relabelAt([a.x + (p0[0] + pn[0]) / 2, a.y + (p0[1] + pn[1]) / 2], op.label);
        await fresh();
      } else if (op.k === 'place') {
        // Puts a start component where the layout wants it, dragged by its middle.
        await tool('v');
        const q = bboxes[op.key];
        const to = P(...op.at);
        await drag([q.x + q.w / 2, q.y + q.h / 2], to);
        await p.keyboard.press('Escape');
        q.x = to[0] - q.w / 2; q.y = to[1] - q.h / 2;
        await fresh();
      } else if (op.k === 'move') {
        // Drag a box by its corner, as a learner tidying up would.
        await tool('v');
        const q = bboxes[op.key];
        await drag([q.x + 8, q.y + 8], [q.x + 8 + op.by[0], q.y + 8 + op.by[1]]);
        await p.keyboard.press('Escape');
        q.x += op.by[0]; q.y += op.by[1];
        await fresh();
      } else throw new Error('unknown op ' + op.k);
    }
    await p.keyboard.press('Escape'); await blank(); await W(1200);
    async function setParams(key, params) {
      await tool('v');
      const [x, y] = mid(key);
      await p.mouse.click(...S(x, y)); await W(500);
      for (const [label, v] of Object.entries(params)) {
        const re = new RegExp('^' + label);
        const num = p.getByLabel(re).and(p.locator('input[inputmode=decimal]')).first();
        const range = p.getByLabel(re).and(p.locator('input[type=range]')).first();
        if (await num.isVisible().catch(() => false)) { await num.fill(String(v), { timeout: 5000 }); await num.press('Tab'); }
        else if (await range.isVisible().catch(() => false)) {
          const [min, max, step] = await range.evaluate((e) => [Number(e.min), Number(e.max), Number(e.step) || 1]);
          let c = Math.min(max, Math.max(min, v));
          c = Number((min + Math.round((c - min) / step) * step).toFixed(6));
          if (c !== v) warnings.push(`${key}.${label}: the slider holds ${c} (its range and step), wanted ${v}`);
          // Set as a person dragging would: the native value, then the input event React listens for.
          await range.evaluate((e, val) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, String(val)); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, c);
        } else { await p.screenshot({ path: process.env.CORPUS_FAIL_PNG ?? 'fail.png' }); throw new Error('no input ' + label + ' for ' + key); }
        await W(250);
      }
      await p.keyboard.press('Escape');
      await blank(); await W(300);
    }
    // Export: the board's own saved scene, wrapped as an .excalidraw file.
    const elements = await scene(p, entry.key);
    const file = { type: 'excalidraw', version: 2, source: BASE, elements, appState: { viewBackgroundColor: '#ffffff', gridSize: null }, files: {} };
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, spec.id + '.excalidraw'), JSON.stringify(file, null, 2) + '\n');
    await p.screenshot({ path: path.join(outDir, spec.id + '.png'), clip: await canvas.boundingBox() });
    const missing = Object.entries(ids).filter(([, v]) => !elements.some((e) => e.id === v)).map(([k]) => k);
    if (missing.length) throw new Error('elements not in export: ' + missing.join(','));
    return { ids, errors, warnings };
  } finally {
    await b.close();
  }
}

// intent.json from a spec, the keys resolved to the drawn element ids.
export function intent(spec, ids) {
  const id = (k) => { if (!ids[k]) throw new Error(spec.id + ': no element for ' + k); return ids[k]; };
  const { scenario, style, heldOut } = spec;
  return {
    scenario, style, heldOut,
    nodes: spec.intent.nodes.map((n) => ({ elementId: id(n.key), type: n.type, label: n.label, params: n.params ?? {}, ...(n.copies ? { copies: n.copies.map(id) } : {}) })),
    edges: spec.intent.edges.map((e) => ({ from: id(e.from), to: id(e.to), ops: e.ops ?? [], async: !!e.async, ...(e.missOf ? { missOf: id(e.missOf) } : {}), ...(e.fanout ? { fanout: e.fanout } : {}), ...(e.via ? { elementIds: e.via.map(id) } : {}) })),
    ignore: (spec.intent.ignore ?? []).map(id),
    why: spec.intent.why,
  };
}
