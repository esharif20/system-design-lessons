// Playwright from the global install; the dev server must already be running (never started here).
import pkg from '/Users/eshansharif/.npm-global/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
const exe = process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-mac-arm64/chrome-headless-shell';
export const BASE = process.env.CORPUS_BASE ?? 'http://localhost:3000';
export async function open() {
  const b = await chromium.launch({ executablePath: exe });
  const ctx = await b.newContext({ viewport: { width: 2600, height: 1300 } });
  const p = await ctx.newPage();
  return { b, p };
}
export const scene = (p, key) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || '{"elements":[]}').elements, key);
