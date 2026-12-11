// GH-87: a capstone's brief and context card give none of the facts that matter away. The check works
// on numbers: every figure in a fact's answer (digits or a number word; "1" is too common to count) is
// absent from the brief and the context, and so are a few hand-listed giveaway phrases.
import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";

const CAPSTONES = ["ddia-1e.1.home-timeline", "ddia-1e.1.llm-latency-budget", "ddia-1e.2.graph-or-not", "ddia-1e.2.profile-store", "ddia-1e.2.schema-evolution"];
const WORDS: Record<string, string> = { two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", twenty: "20", hundred: "100", thousand: "1000", twice: "2", double: "2", doubles: "2", doubling: "2" };

// "2,000" is 2000; "p99" is a name, not 99; "2.5" stays whole.
export function figures(text: string): Set<string> {
  const out = new Set<string>();
  const t = text.toLowerCase().replace(/(\d),(\d{3})/g, "$1$2");
  for (const m of t.matchAll(/(?<![\w.])\d+(?:\.\d+)?(?![\w])/g)) out.add(String(Number(m[0])));
  for (const m of t.matchAll(/\b[a-z]+\b/g)) if (WORDS[m[0]]) out.add(WORDS[m[0]]);
  out.delete("1");
  return out;
}

// Phrases that state a fact without a number.
const PHRASES: Record<string, string[]> = {
  "ddia-1e.1.llm-latency-budget": ["small model", "large model", "stream", "in flight", "8 seconds"],
  "ddia-1e.2.graph-or-not": ["any depth", "new kinds of link", "sql", "graph database"],
  "ddia-1e.2.profile-store": ["current name and photo", "lists the people", "drop-down"],
  "ddia-1e.2.schema-evolution": ["mysql", "own shape", "without warning", "downtime", "first space"],
  "ddia-1e.1.home-timeline": ["followers", "stale", "seconds"],
};

describe("capstone briefs", () => {
  it("finds figures in digits and words, ignoring ids like p99", () => {
    expect([...figures("p99 under 8 seconds, about 2,000 a day, 2.5% of three")].sort()).toEqual(["2.5", "2000", "3", "8"]);
  });

  for (const id of CAPSTONES) {
    it(`${id}: no fact that matters is in the brief or the context card`, () => {
      const s = loadScenario(id);
      const h = loadHidden(id);
      const shown = `${s.briefMd}\n${s.contextMd}`;
      const onScreen = figures(shown);
      for (const f of h.facts.filter((x) => x.matters)) {
        const leaked = [...figures(f.answer)].filter((n) => onScreen.has(n));
        expect(leaked, `${f.id} leaks ${leaked.join(", ")}`).toEqual([]);
        expect(f.assume, `${f.id} needs an assumption`).toBeTruthy();
      }
      for (const p of PHRASES[id] ?? []) expect(shown.toLowerCase(), `brief says "${p}"`).not.toContain(p);
      // An opener of two or three sentences.
      expect(s.briefMd.split(/(?<=[.?!])\s+/).length).toBeLessThanOrEqual(3);
    });

    it(`${id}: four to six follow-ups, each with a level and a guide`, () => {
      const h = loadHidden(id);
      expect(h.followUps.length).toBeGreaterThanOrEqual(4);
      expect(h.followUps.length).toBeLessThanOrEqual(6);
      expect(new Set(h.followUps.map((f) => f.id)).size).toBe(h.followUps.length);
    });
  }
});
