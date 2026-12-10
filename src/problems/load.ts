// Problem content loaders (server side: they read content/ from disk). Problems live at
// content/problems/<pattern slug>/<id>.json; the pattern roadmap at content/patterns.json.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type Pattern, Patterns, Problem } from "@/src/contracts";

const root = (dir?: string) => dir ?? path.join(process.cwd(), "content");
const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));

export const loadPatterns = (dir?: string): Pattern[] => Patterns.parse(readJson(path.join(root(dir), "patterns.json")));

// Every problem, by pattern roadmap order then id. A problem filed under the wrong pattern's directory
// is an error, so the path and the `pattern` field cannot drift apart.
export function loadProblems(dir?: string): Problem[] {
  const patterns = loadPatterns(dir);
  const out: Problem[] = [];
  for (const p of patterns) {
    const d = path.join(root(dir), "problems", p.slug);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((f) => f.endsWith(".json")).sort()) {
      const problem = Problem.parse(readJson(path.join(d, f)));
      if (problem.id !== f.slice(0, -5)) throw new Error(`${p.slug}/${f}: id ${problem.id} does not match the file name`);
      if (problem.pattern !== p.id) throw new Error(`${p.slug}/${f}: pattern ${problem.pattern} filed under ${p.id}`);
      out.push(problem);
    }
  }
  return out;
}

export function loadProblem(id: string, dir?: string): Problem {
  const p = loadProblems(dir).find((x) => x.id === id);
  if (!p) throw new Error(`unknown problem: ${id}`);
  return p;
}
