// Server side: which items exist, and the patterns each one counts towards. The browser's own list is
// not trusted.
import { loadScenario } from "@/src/content";
import { loadProblems } from "@/src/problems/load";
import { CAPSTONE_PATTERNS } from "./capstones";
import type { AttemptInput } from "./types";

// Returns the attempts for items that exist, each once, with the item's patterns.
export function knownAttempts(attempts: readonly AttemptInput[]): AttemptInput[] {
  let problems: Map<string, AttemptInput["patternIds"]> | undefined;
  const patternsOf = ({ itemKind, itemId }: AttemptInput): AttemptInput["patternIds"] | undefined => {
    if (itemKind === "problem") {
      problems ??= new Map(loadProblems().map((p) => [p.id, [...new Set([p.pattern, ...p.secondary])].slice(0, 4)]));
      return problems.get(itemId);
    }
    try {
      loadScenario(itemId);
    } catch {
      return undefined;
    }
    return CAPSTONE_PATTERNS[itemId] ?? [];
  };
  const unique = new Map(attempts.map((a) => [a.id, a]));
  return [...unique.values()].flatMap((a) => {
    const patternIds = patternsOf(a);
    return patternIds ? [{ ...a, patternIds }] : [];
  });
}
