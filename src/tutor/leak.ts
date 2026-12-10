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

// Numbers written as words ("ten times", "twenty-five", "a thousand"). "A hundred" and "a thousand"
// count as 100 and 1,000; "half" and "twice" are left alone as ordinary speech.
const UNITS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000 };
const NUMBER_WORD = [...Object.keys(UNITS), ...Object.keys(TENS), ...Object.keys(SCALES)].join("|");
const WORD_RUN = new RegExp(`\\b(?:a\\s+)?(?:(?:${NUMBER_WORD})(?:[\\s-]+(?:and\\s+)?)?)+\\b`, "gi");
export function wordNumbers(text: string): { text: string; value: number }[] {
  const out: { text: string; value: number }[] = [];
  for (const m of text.matchAll(WORD_RUN)) {
    const words = m[0].toLowerCase().split(/[\s-]+/).filter((w) => w && w !== "and");
    let total = 0, part = 0, any = false;
    for (const w of words) {
      if (w === "a") part = 1;
      else if (w in UNITS) part += UNITS[w];
      else if (w in TENS) part += TENS[w];
      else if (w === "hundred") part = (part || 1) * 100;
      else {
        total += (part || 1) * SCALES[w];
        part = 0;
      }
      any ||= w !== "a";
    }
    if (any) out.push({ text: m[0].trim(), value: total + part });
  }
  return out;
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
  for (const w of wordNumbers(hintMd)) if (!allowed(w.value, g.numbers)) leaks.push({ kind: "number", detail: w.text });
  return leaks;
}
