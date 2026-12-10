// The deterministic leak checker for hints below rung 5 (GH-67; the policy-plus-checker split of
// arXiv 2608.12292, summarised in .tsf/research/ai-tutoring.md section 3). A model told not to give
// the answer still does under pressure, so the rules are checked in code after it replies.
import type { Ground } from "./ground";

export type Leak = { kind: "names_missing" | "reference_list" | "number"; detail: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The word or a common form of it: caches, cached, caching, sharding.
const mentions = (text: string, word: string) =>
  new RegExp(`(^|[^a-z0-9])(${escape(word)}(s|es|d|ed|ing)?|${escape(word.replace(/e$/, ""))}ing)([^a-z0-9]|$)`, "i").test(text);

// Numbers a hint may use without coming from the run: counting words written as digits.
const FREE = [0, 1, 2, 100];

// A quoted number matches an allowed one when it is that number as rounded for display, or a
// fraction shown as a percentage (0.4 as "40%").
function allowed(x: number, ok: readonly number[]): boolean {
  // Whole-number rounding for values of 10 and up, one decimal place below (as src/problems/feedback.ts).
  const near = (a: number) => Math.abs(x - a) <= Math.max(Math.abs(a) >= 10 ? 0.5 : 0.05, Math.abs(a) * 0.01);
  return FREE.includes(x) || ok.some((a) => near(a) || (Math.abs(a) <= 1 && near(a * 100)));
}

export function findLeaks(hintMd: string, g: Pick<Ground, "missing" | "referenceLists" | "numbers" | "learnerWords">): Leak[] {
  const leaks: Leak[] = [];
  for (const w of g.missing) if (mentions(hintMd, w)) leaks.push({ kind: "names_missing", detail: w });
  // A reference's node list: three or more of one design's parts named together, at least one of
  // them not on the learner's board. Naming the learner's own parts is fine.
  for (const list of g.referenceLists) {
    const named = [...new Set(list)].filter((w) => mentions(hintMd, w));
    if (named.length >= Math.min(3, list.length) && list.length >= 2 && named.some((w) => !g.learnerWords.includes(w))) {
      leaks.push({ kind: "reference_list", detail: named.join(", ") });
      break;
    }
  }
  for (const m of hintMd.matchAll(/(?<![\w.])\d[\d,]*(?:\.\d+)?/g)) {
    const x = Number(m[0].replace(/,/g, ""));
    if (Number.isFinite(x) && !allowed(x, g.numbers)) leaks.push({ kind: "number", detail: m[0] });
  }
  return leaks;
}
