// Claims to check against the book (GH-33): every piece of public content that cites a section, and
// every number we present as the book's. Pure: the loader (load.ts) reads the files.
//
// - lesson.md: each step (Text, Key idea, Book example) under its **Ref.** section.
// - terms.json: each definition under its ref.
// - scenarios: each concept and reference solution under its refs. hidden.json facts are scenario
//   inputs, not claims about the book, so they are not checked.
// - scene steps: their words under the section of the lesson step they teach. Their numbers come
//   from the simulator or diagrams.json through {placeholders}, so they are left out here.
// - scene blocks: each hover explanation (its line and why) under its own ref; one marked ours has none (GH-56).
// - diagrams.json: each diagram's scalar figures (arrays are sample or computed series).
// - problems (GH-70): the brief, each approach's trade-offs and each wrong design's why, under the
//   line's own ref or else the problem's first; probe lines under their own ref. Feedback lines, spot
//   explanations and probes with no ref are reported as ours.

import type { Problem } from "@/src/contracts";

export type Ref = { section?: string; page?: number };
export type Claim = {
  id: string;
  file: string; // repo-relative
  step?: string; // lesson step id, e.g. "3.3"
  chapter: number;
  kind: "text" | "number";
  text: string; // our own words, sent to the judge; never printed
  ref?: Ref;
  ours?: boolean; // flagged in content as our own (sample data, reasoning beyond the book): reported, not judged
};

type PageRef = { book: string; chapter: number; page: number; section?: string };
type CitedLike = { ref?: { chapter: number; section?: string }; ours?: boolean };
type StepLike = {
  id: string; lesson?: string; title?: string; body?: string[]; card?: { text: string }; callout?: { text: string };
  whatIf?: { options: ({ id: string; label: string; note: string } & CitedLike)[] };
  predict?: { question: string; options: { id: string; label: string }[]; answer: string; why: string; ref: { chapter: number; section?: string } };
};
type EntityLike = { id: string; explain?: { line: string; why: string[]; ref?: { chapter: number; section?: string }; ours?: boolean } };
export type ChapterContent = {
  book: string;
  chapter: number;
  dir: string; // e.g. content/ddia-1e/ch01
  lessonMd?: string;
  terms?: { term: string; definitionMd: string; ref: PageRef }[];
  scenarios?: { id: string; folder?: string; concepts: { term: string; ref: PageRef }[]; referenceSolutions: { id: string; title: string; whyMd: string; refs: PageRef[]; ours?: boolean }[] }[];
  diagrams?: Record<string, unknown>;
  scenes?: { file: string; scene: { id: string; steps: StepLike[]; entities?: EntityLike[] } }[];
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const toRef = (r: PageRef): Ref => ({ section: r.section, page: r.page });

// "**Ref.** DDIA 1e, ch. 1, Describing Load." -> "Describing Load". A section that ends in "?" keeps it.
export function parseRefLine(line: string): string | undefined {
  const m = /^\*\*Ref\.\*\*\s*DDIA 1e, ch\. \d+, (.+?)\.?\s*$/.exec(line.trim());
  return m?.[1].trim();
}

export function lessonClaims(c: ChapterContent): Claim[] {
  if (!c.lessonMd) return [];
  const out: Claim[] = [];
  const steps = c.lessonMd.split(/^### Step /m).slice(1);
  for (const block of steps) {
    const head = /^([\d.]+):\s*(.*)$/m.exec(block);
    if (!head) continue;
    const field = (name: string) => new RegExp(`^\\*\\*${name}\\.\\*\\*\\s*([\\s\\S]*?)(?=\\n\\*\\*[A-Z][\\w ]*\\.\\*\\*|\\n---|\\n## |$)`, "m").exec(block)?.[1].trim();
    // Sentences opening "In this model" describe our simulator or our worked example, not the book:
    // they are reported as ours, and the rest of the step is judged against its section.
    const { book, model } = splitModel(sentencesOf(field("Text") ?? ""));
    const text = [head[2], book.join(" "), field("Key idea"), field("Book example")].filter(Boolean).join("\n");
    const refLine = block.split("\n").find((l) => l.startsWith("**Ref.**"));
    const ref = refLine ? { section: parseRefLine(refLine) } : undefined;
    out.push({ id: `lesson:${head[1]}`, file: `${c.dir}/lesson.md`, step: head[1], chapter: c.chapter, kind: "text", text, ref });
    if (model.length) out.push({ id: `lesson:${head[1]}:model`, file: `${c.dir}/lesson.md`, step: head[1], chapter: c.chapter, kind: "text", text: model.join(" "), ref, ours: true });
  }
  return out;
}

// A sentence that opens "In this model" or "In this scenario's model" says, in words the learner reads
// too, that it describes our simulator, not the book. It is split off and reported as ours, so the
// rest of the text is still judged against its section.
const MODEL = /^In this (?:scenario's )?model\b/;
export function splitModel(sentences: string[]): { book: string[]; model: string[] } {
  return { book: sentences.filter((x) => !MODEL.test(x.trim())), model: sentences.filter((x) => MODEL.test(x.trim())) };
}
const sentencesOf = (md: string) => md.split(/(?<=[.!?])\s+(?=[A-Z])/);

// Lesson step id -> its Ref section, for scenes.
const sectionsByStep = (lesson: Claim[]) => new Map(lesson.map((l) => [l.step!, l.ref?.section]));

export function extractClaims(c: ChapterContent): Claim[] {
  const lesson = lessonClaims(c);
  const out: Claim[] = [...lesson];
  for (const t of c.terms ?? []) {
    out.push({ id: `term:${slug(t.term)}`, file: `${c.dir}/terms.json`, chapter: t.ref.chapter, kind: "text", text: `${t.term}: ${t.definitionMd}`, ref: toRef(t.ref) });
  }
  for (const s of c.scenarios ?? []) {
    const file = `${c.dir}/scenarios/${s.folder ?? s.id}/scenario.json`;
    for (const k of s.concepts) out.push({ id: `scenario:${s.id}:concept:${slug(k.term)}`, file, chapter: k.ref.chapter, kind: "text", text: `The book discusses ${k.term}.`, ref: toRef(k.ref) });
    for (const r of s.referenceSolutions) {
      if (!r.refs.length) continue;
      const ref = { section: r.refs[0].section, page: r.refs[0].page };
      const { book, model } = r.ours ? { book: sentencesOf(r.whyMd), model: [] } : splitModel(sentencesOf(r.whyMd));
      out.push({ id: `scenario:${s.id}:solution:${r.id}`, file, chapter: r.refs[0].chapter, kind: "text", text: `${r.title}: ${book.join(" ")}`, ref, ...(r.ours ? { ours: true } : {}) });
      if (model.length) out.push({ id: `scenario:${s.id}:solution:${r.id}:model`, file, chapter: r.refs[0].chapter, kind: "text", text: model.join(" "), ref, ours: true });
    }
  }
  const bySection = sectionsByStep(lesson);
  for (const { file, scene } of c.scenes ?? []) {
    for (const { id, explain } of scene.entities ?? []) {
      if (!explain) continue;
      const { book, model } = explain.ours ? { book: explain.why, model: [] } : splitModel(explain.why);
      const claim = { file, chapter: explain.ref?.chapter ?? c.chapter, kind: "text" as const, ...(explain.ref ? { ref: { section: explain.ref.section } } : {}) };
      out.push({ ...claim, id: `explain:${scene.id}:${id}`, text: [`${explain.line}.`, ...book].join(" "), ...(explain.ours ? { ours: true } : {}) });
      if (model.length) out.push({ ...claim, id: `explain:${scene.id}:${id}:model`, text: model.join(" "), ours: true });
    }
    for (const st of scene.steps) {
      const { book, model } = splitModel(st.body ?? []);
      const fill = (xs: (string | undefined)[]) => xs.filter(Boolean).join("\n").replace(/\{[^}]+\}/g, "N");
      const words = fill([st.title, ...book, st.card?.text, st.callout?.text]);
      const section = st.lesson ? bySection.get(st.lesson) : undefined;
      if (words.trim()) out.push({ id: `scene:${scene.id}:${st.id}`, file, step: st.lesson, chapter: c.chapter, kind: "text", text: words, ref: section ? { section } : undefined });
      if (model.length) out.push({ id: `scene:${scene.id}:${st.id}:model`, file, step: st.lesson, chapter: c.chapter, kind: "text", text: fill(model), ref: section ? { section } : undefined, ours: true });
      // "What if" options and the predict answer (GH-73, GH-74): each under its own ref, or ours.
      for (const o of st.whatIf?.options ?? []) {
        out.push({ id: `whatif:${scene.id}:${st.id}:${o.id}`, file, step: st.lesson, chapter: o.ref?.chapter ?? c.chapter, kind: "text", text: fill([`${o.label}.`, o.note]), ...(o.ref ? { ref: { section: o.ref.section } } : { ours: true }) });
      }
      const p = st.predict;
      if (p) {
        const answer = p.options.find((o) => o.id === p.answer)?.label;
        out.push({ id: `predict:${scene.id}:${st.id}`, file, step: st.lesson, chapter: p.ref.chapter, kind: "text", text: fill([p.question, answer, p.why]), ref: { section: p.ref.section } });
      }
    }
  }
  for (const [name, d] of Object.entries(c.diagrams ?? {})) {
    const figures = scalars(d);
    const ours = (d as { ours?: unknown } | null)?.ours === true;
    if (figures.length) out.push({ id: `diagram:${name}`, file: `${c.dir}/diagrams.json`, chapter: c.chapter, kind: "number", text: `Figures in the "${name}" diagram: ${figures.join("; ")}`, ...(ours ? { ours: true } : {}) });
  }
  return out;
}

// A problem's claims sit in the chapter its ref names, which need not have content here yet.
export function problemClaims(p: Problem, file: string, book: string): Claim[] {
  const out: Claim[] = [];
  const own = (refs: PageRef[]) => refs.find((r) => r.book === book);
  const main = own(p.refs);
  // With no ref a line is ours; it is still filed under the problem's chapter, so --chapter finds it.
  const add = (id: string, md: string, ref: PageRef | undefined) => {
    const home = ref ?? main;
    if (!home) return;
    const { book: said, model } = ref ? splitModel(sentencesOf(md)) : { book: sentencesOf(md), model: [] };
    const claim = { file, chapter: home.chapter, kind: "text" as const, ...(ref ? { ref: toRef(ref) } : {}) };
    const words = (xs: string[]) => xs.join(" ").replace(/%?\{[^}]+\}/g, "N");
    if (said.length) out.push({ ...claim, id: `problem:${p.id}:${id}`, text: words(said), ...(ref ? {} : { ours: true }) });
    if (model.length) out.push({ ...claim, id: `problem:${p.id}:${id}:model`, text: words(model), ours: true });
  };
  // A brief sets our own exercise, with our numbers: ours, as scenario briefs are (they are no claim).
  add("brief", p.briefMd, undefined);
  for (const a of p.approaches) {
    add(`approach:${a.id}`, a.tradeoffsMd, own(a.refs) ?? main);
    for (const x of a.probes) add(`probe:${a.id}:${x.id}`, x.lessonMd, x.ref && own([x.ref]));
    a.feedback.forEach((f, i) => add(`feedback:${a.id}:${i + 1}`, f.md, undefined));
  }
  for (const w of p.wrong) add(`wrong:${w.id}`, w.whyMd, own(w.refs) ?? main);
  for (const x of p.spot?.probes ?? []) add(`spot-probe:${x.id}`, x.lessonMd, x.ref && own([x.ref]));
  for (const o of p.spot?.options ?? []) add(`spot:${o.id}`, o.whyMd, undefined);
  return out;
}

// "operations.0.name=timeline reads" style pairs, flattened to "timeline reads perSecond 300000".
function scalars(v: unknown, label = ""): string[] {
  if (Array.isArray(v)) {
    // Arrays of objects are records ("operations"); arrays of bare numbers are series and skipped.
    return v.every((x) => typeof x === "object" && x !== null) ? v.flatMap((x) => scalars(x, label)) : [];
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name : "";
    const inner = Object.entries(o).flatMap(([k, x]) => (k === "name" || k === "caption" || k === "unit" ? [] : scalars(x, [label, name, k].filter(Boolean).join(" "))));
    return inner;
  }
  return typeof v === "number" ? [`${label} ${v}`.trim()] : [];
}
