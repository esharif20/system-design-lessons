// Reads content/<book>/chNN/ into ChapterContent for extract.ts, and the practice problems' claims. Scene modules are imported, so this
// runs under tsx or vitest; any export with a scene (a SceneSpec or a block holding one) is used.
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadPatterns, loadProblems } from "@/src/problems/load";
import { type ChapterContent, type Claim, extractClaims, problemClaims } from "./extract";

const json = async <T>(file: string): Promise<T | undefined> => (existsSync(file) ? (JSON.parse(await readFile(file, "utf8")) as T) : undefined);

type SceneLike = { id: string; steps: { id: string }[] };
const asScene = (v: unknown): SceneLike | undefined => {
  const o = v as { id?: unknown; steps?: unknown; scene?: unknown };
  if (o && typeof o === "object" && typeof o.id === "string" && Array.isArray(o.steps)) return o as SceneLike;
  if (o && typeof o === "object" && o.scene) return asScene(o.scene);
  return undefined;
};

export async function loadChapters(root: string, book: string, only?: number[]): Promise<ChapterContent[]> {
  const bookDir = path.join(root, "content", book);
  const dirs = (await readdir(bookDir, { withFileTypes: true })).filter((d) => d.isDirectory() && /^ch\d+$/.test(d.name)).map((d) => d.name).sort();
  const out: ChapterContent[] = [];
  for (const name of dirs) {
    const chapter = Number(name.slice(2));
    if (only && !only.includes(chapter)) continue;
    const abs = path.join(bookDir, name);
    const dir = `content/${book}/${name}`;
    const scenarioDir = path.join(abs, "scenarios");
    const scenarios = existsSync(scenarioDir)
      ? (
          await Promise.all(
            (await readdir(scenarioDir)).sort().map(async (folder) => {
              const s = await json<NonNullable<ChapterContent["scenarios"]>[number]>(path.join(scenarioDir, folder, "scenario.json"));
              return s && { ...s, folder };
            }),
          )
        ).filter((s) => s !== undefined)
      : [];
    const sceneDir = path.join(abs, "scenes");
    const scenes: NonNullable<ChapterContent["scenes"]> = [];
    if (existsSync(sceneDir)) {
      for (const f of (await readdir(sceneDir)).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).sort()) {
        const mod = (await import(pathToFileURL(path.join(sceneDir, f)).href)) as Record<string, unknown>;
        const found = Object.values(mod).map(asScene).filter((s) => s !== undefined);
        for (const scene of new Map(found.map((s) => [s.id, s])).values()) scenes.push({ file: `${dir}/scenes/${f}`, scene: scene as never });
      }
    }
    out.push({
      book,
      chapter,
      dir,
      lessonMd: existsSync(path.join(abs, "lesson.md")) ? await readFile(path.join(abs, "lesson.md"), "utf8") : undefined,
      terms: await json(path.join(abs, "terms.json")),
      scenarios,
      diagrams: await json(path.join(abs, "diagrams.json")),
      scenes,
    });
  }
  return out;
}

// Every claim of a book: its chapters' content, then the problems, each filed under the chapter it
// cites (content/problems is not split by chapter).
export async function loadClaims(root: string, book: string, only?: number[]): Promise<Claim[]> {
  const content = path.join(root, "content");
  const slugs = new Map(loadPatterns(content).map((p) => [p.id, p.slug]));
  const problems = loadProblems(content).flatMap((p) => problemClaims(p, `content/problems/${slugs.get(p.pattern)}/${p.id}.json`, book));
  return [...(await loadChapters(root, book, only)).flatMap(extractClaims), ...problems.filter((c) => !only || only.includes(c.chapter))];
}
