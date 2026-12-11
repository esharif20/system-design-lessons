// The test cases a drawing is run against, from the id its intent names. Problems run their default
// variant (the problem as written, as /practice does); slices and the capstone their authored cases.
import { readdirSync } from "node:fs";
import path from "node:path";
import { LEVELS, type TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { loadProblems } from "@/src/problems/load";
import { variant } from "@/src/problems/variant";
import type { Op } from "../read/suggest";

export type Resolved = { id: string; kind: "problem" | "slice" | "chapter"; testCases: TestCase[]; ops: Op[] };

const opsOf = (tcs: TestCase[]): Op[] => {
  const seen = new Map<string, Op>();
  for (const tc of tcs) for (const o of tc.load.operations) if (!seen.has(o.name)) seen.set(o.name, { name: o.name, kind: o.kind === "write" ? "write" : "read" });
  return [...seen.values()];
};

function chapterScenarioId(slug: string): string | undefined {
  const book = path.join(process.cwd(), "content", "ddia-1e");
  for (const ch of readdirSync(book).filter((d) => /^ch\d+$/.test(d))) {
    try {
      if (readdirSync(path.join(book, ch, "scenarios")).includes(slug)) return `ddia-1e.${Number(ch.slice(2))}.${slug}`;
    } catch {
      /* a chapter without scenarios */
    }
  }
  return undefined;
}

// Accepts "one-database-melts", "slice.ticketing.event-page[.level]", "ticketing/event-page",
// "home-timeline" and "ddia-1e.1.home-timeline".
export function resolveScenario(id: string): Resolved {
  const problem = loadProblems().find((p) => p.id === id);
  if (problem) {
    const testCases = variant(problem).testCases;
    return { id, kind: "problem", testCases, ops: opsOf(testCases) };
  }
  const slice = id.match(/^(?:slice\.)?([a-z0-9-]+)[./]([a-z0-9-]+)(?:\.([a-z]+))?$/);
  if (slice && !id.startsWith("ddia-")) {
    const level = (LEVELS as readonly string[]).includes(slice[3] ?? "") ? slice[3] : LEVELS[0];
    const s = loadScenario(`slice.${slice[1]}.${slice[2]}.${level}`);
    return { id, kind: "slice", testCases: s.testCases, ops: opsOf(s.testCases) };
  }
  const full = id.startsWith("ddia-") ? id : chapterScenarioId(id);
  if (!full) throw new Error(`unknown scenario: ${id}`);
  const s = loadScenario(full);
  return { id, kind: "chapter", testCases: s.testCases, ops: opsOf(s.testCases) };
}
