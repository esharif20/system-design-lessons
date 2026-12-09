// Reads a chapter's lesson script (content/<book>/<ch>/lesson.md) into sections and steps.
// Each step carries the script's Scene, Text, Key idea, Book example and Ref paragraphs; **bold**
// spans are kept, because the step panel turns them into term popovers.
export type LessonStep = {
  id: string; // "3.3"
  title: string;
  scene: string;
  text: string;
  key: string;
  book: string;
  ref: string;
};
export type LessonSection = { n: number; title: string; steps: LessonStep[] };

const FIELDS: [keyof LessonStep, string][] = [["scene", "Scene"], ["text", "Text"], ["key", "Key idea"], ["book", "Book example"], ["ref", "Ref"]];

export function parseLesson(md: string): LessonSection[] {
  const sections: LessonSection[] = [];
  let step: LessonStep | null = null;
  let field: keyof LessonStep | null = null;
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    const sec = /^## Section (\d+): (.+)$/.exec(line);
    if (sec) { sections.push({ n: Number(sec[1]), title: sec[2].trim(), steps: [] }); step = null; field = null; continue; }
    if (/^## /.test(line)) { step = null; field = null; continue; } // e.g. "Coverage check": not a section
    const st = /^### Step (\d+\.\d+): (.+)$/.exec(line);
    if (st && sections.length) {
      step = { id: st[1], title: st[2].trim(), scene: "", text: "", key: "", book: "", ref: "" };
      sections[sections.length - 1].steps.push(step);
      field = null;
      continue;
    }
    if (!step) continue;
    const f = FIELDS.find(([, label]) => line.startsWith(`**${label}.**`));
    if (f) { field = f[0]; step[field] = line.slice(f[1].length + 5).trim(); continue; }
    if (line === "---" || line === "") { if (line === "---") field = null; continue; }
    if (field) step[field] = `${step[field]} ${line.trim()}`.trim();
  }
  return sections;
}

// "Twitter in 2012 had two main operations. Reading..." -> one sentence per entry.
export const sentences = (text: string): string[] => text.split(/(?<=[.!?])\s+(?=[A-Z"(])/).filter(Boolean);
