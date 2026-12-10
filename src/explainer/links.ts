// The lesson and the practice, linked both ways. Everything is derived from the content: each
// scenario's `concepts` (term + section) against each lesson step's Ref line and bold terms. Pure,
// so the chapter page can build it in the browser and the scenario page on the server.
import { chapterItems } from "@/src/scene/chapter";
import type { LessonSection, LessonStep } from "@/src/scene/lesson";
import type { SceneBlock } from "@/src/scene/types";
import { segments, type Terms } from "./parse";

type Concept = { term: string; ref: { section?: string } };
export type Practice = { id: string; title: string; href: string; concepts?: Concept[] };

// `key` is what ?step= takes; `n` is the number the chapter tree shows (section.position).
export type Revisit = { term: string; key: string; n: string; href: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Whole words, tolerating a plural: "percentiles" finds "percentile" and the other way round.
const mentions = (text: string, term: string) =>
  new RegExp(`(?<![\\w-])${term.split(" ").map((w) => `${escape(w.replace(/s$/, ""))}s?`).join("[\\s-]+")}(?![\\w-])`, "i").test(text);

const inSection = (s: LessonStep, section?: string) => !!section && s.ref.replace(/\.$/, "").endsWith(`, ${section}`);

// The steps that teach one concept, narrowest evidence first: in the concept's own section, the
// steps that bold the term, else those that mention it; failing that the same anywhere in the
// chapter; failing that the whole section.
function teaching(steps: LessonStep[], terms: Terms, c: Concept): LessonStep[] {
  const wanted = c.term.toLowerCase();
  const bold = (s: LessonStep) =>
    segments([s.text, s.key, s.book].join(" "), terms).some((g) => g.kind === "term" && g.term?.term.toLowerCase() === wanted);
  const said = (s: LessonStep) => mentions([s.title, s.text, s.key].join(" ").replace(/\*\*/g, ""), c.term);
  const own = steps.filter((s) => inSection(s, c.ref.section));
  for (const found of [own.filter(bold), own.filter(said), steps.filter(bold), steps.filter(said)]) {
    if (found.length) return found;
  }
  return own;
}

export function linkIndex(sections: LessonSection[], terms: Terms, scenarios: Practice[]) {
  const steps = sections.flatMap((s) => s.steps);
  const table = new Map(
    scenarios.map((s) => [s.id, new Map((s.concepts ?? []).map((c) => [c.term, teaching(steps, terms, c).map((x) => x.id)]))]),
  );
  const stepsFor = (scenarioId: string, term: string): string[] => table.get(scenarioId)?.get(term) ?? [];
  const practiceFor = (stepId: string): Practice[] =>
    scenarios.filter((s) => (s.concepts ?? []).some((c) => stepsFor(s.id, c.term).includes(stepId)));
  return { stepsFor, practiceFor };
}

// One link per concept of a scenario, to the first step that teaches it.
export function revisits(
  chapter: { book: string; n: number },
  sections: LessonSection[],
  blocks: SceneBlock[],
  terms: Terms,
  scenario: Practice,
): Revisit[] {
  const items = chapterItems(sections, blocks);
  const { stepsFor } = linkIndex(sections, terms, [scenario]);
  return (scenario.concepts ?? []).flatMap((c) => {
    const item = items.find((x) => x.lesson.id === stepsFor(scenario.id, c.term)[0]);
    if (!item) return [];
    const position = items.filter((x) => x.section === item.section).indexOf(item) + 1;
    return [{
      term: c.term,
      key: item.key,
      n: `${sections[item.section].n}.${position}`,
      href: `/books/${chapter.book}/ch${String(chapter.n).padStart(2, "0")}?step=${encodeURIComponent(item.key)}`,
    }];
  });
}

// The concept a piece of feedback is about, if its words name one. The longest term wins, so
// "tail latency amplification" is not read as "tail latencies".
export function conceptIn(text: string, links: Revisit[]): Revisit | undefined {
  const plain = text.replace(/[*_]/g, " ");
  return [...links].sort((a, b) => b.term.length - a.term.length).find((l) => mentions(plain, l.term));
}
