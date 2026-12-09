// Reads a book PDF into page texts and its outline with poppler (pdftotext, pdftohtml), in memory.
// Both tools write to stdout only; they run in SCRATCH_DIR so a stray file can never land
// in the repo (ADR 0008).
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { BookSource, OutlineItem } from "./chunk";

const exec = promisify(execFile);

// A failed run's error carries the tool's stdout and stderr, which hold book text, so it is replaced
// by one that names the tool and exit code only (ADR 0008).
async function run(tool: string, args: string[], opts: Parameters<typeof exec>[2] & { encoding: "utf8" }): Promise<{ stdout: string }> {
  try {
    const { stdout } = await exec(tool, args, opts);
    return { stdout: String(stdout) };
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    throw new Error(`${tool} failed (exit ${typeof code === "number" ? code : 1})`);
  }
}
// The agreed place for book extracts on the owner's Mac (ADR 0008); elsewhere (Linux CI) the
// system temp directory.
export const SCRATCH_DIR = existsSync("/private/tmp") ? "/private/tmp/sdm-book" : path.join(os.tmpdir(), "sdm-book");

export async function readBookPdf(pdfPath: string): Promise<BookSource> {
  await mkdir(SCRATCH_DIR, { recursive: true });
  const opts = { cwd: SCRATCH_DIR, maxBuffer: 512 * 1024 * 1024, encoding: "utf8" as const };
  const [text, xml] = await Promise.all([
    run("pdftotext", ["-layout", "-enc", "UTF-8", pdfPath, "-"], opts),
    run("pdftohtml", ["-xml", "-i", "-q", "-nodrm", "-stdout", pdfPath], opts),
  ]);
  const pages = text.stdout.split("\f");
  if (pages.length && pages[pages.length - 1].trim() === "") pages.pop(); // pdftotext ends with \f
  return { pages, outline: parseOutline(xml.stdout) };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENTITIES[e] ?? m),
  );

// The <outline> tree pdftohtml -xml prints after the pages: nested <outline> elements of
// <item page="n">title</item>. Depth is the nesting level, from 0.
export function parseOutline(xml: string): OutlineItem[] {
  const start = xml.indexOf("<outline>");
  if (start < 0) return [];
  const items: OutlineItem[] = [];
  let depth = -1;
  const tag = /<outline>|<\/outline>|<item(?:\s+page="(\d+)")?\s*>([\s\S]*?)<\/item>/g;
  tag.lastIndex = start;
  for (let m = tag.exec(xml); m; m = tag.exec(xml)) {
    if (m[0] === "<outline>") depth++;
    else if (m[0] === "</outline>") {
      if (--depth < 0) break;
    } else if (m[1]) items.push({ title: decode(m[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim(), page: Number(m[1]), depth });
  }
  return items;
}
