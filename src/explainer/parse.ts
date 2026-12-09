// Reads content/<book>/chNN/explainer.mdx. The file uses a small subset of MDX: one `#` title, `##`
// sections, paragraphs, **bold** for book terms and `<Diagram id="..." />` placeholders. A parser for
// that subset is shorter than an MDX toolchain and cannot execute anything from the file.
import type { Terms as TermsSchema } from "@/src/contracts";
export type Terms = import("zod").infer<typeof TermsSchema>;

export type Block = { type: "p"; text: string } | { type: "diagram"; id: string };
export type Section = { id: string; title: string; blocks: Block[] };
export type Explainer = { title: string; intro: Block[]; sections: Section[] };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function parseExplainer(mdx: string): Explainer {
  const out: Explainer = { title: "", intro: [], sections: [] };
  let target: Block[] = out.intro;
  let para: string[] = [];
  const flush = () => {
    if (para.length) target.push({ type: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of mdx.split("\n")) {
    const line = raw.trim();
    const diagram = /^<Diagram\s+id="([^"]+)"\s*\/>$/.exec(line);
    if (line.startsWith("## ")) {
      flush();
      const title = line.slice(3).trim();
      const section: Section = { id: slug(title), title, blocks: [] };
      out.sections.push(section);
      target = section.blocks;
    } else if (line.startsWith("# ")) {
      flush();
      out.title = line.slice(2).trim();
    } else if (diagram) {
      flush();
      target.push({ type: "diagram", id: diagram[1] });
    } else if (line === "") {
      flush();
    } else {
      para.push(line);
    }
  }
  flush();
  return out;
}

export type Segment = { kind: "text"; text: string } | { kind: "term"; text: string; term: Terms[number] | null };

const stem = (w: string) => w.slice(0, 4);
// "scale up" in the prose is the term "scaling up": same word count, each word shares a 4-letter stem.
export function findTerm(text: string, terms: Terms): Terms[number] | null {
  const a = text.toLowerCase().split(/\s+/);
  for (const t of terms) {
    const b = t.term.toLowerCase().split(/\s+/);
    if (a.length === b.length && a.every((w, i) => w === b[i] || (w.length > 3 && b[i].length > 3 && stem(w) === stem(b[i])))) return t;
  }
  return null;
}

// Splits a paragraph at **bold** spans; each bold span is a term, with its entry when one matches.
export function segments(text: string, terms: Terms): Segment[] {
  const out: Segment[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    out.push({ kind: "term", text: m[1], term: findTerm(m[1], terms) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

// "ddia-1e" -> "DDIA 1e"
export const bookShort = (id: string) => id.split("-").map((p, i) => (i === 0 ? p.toUpperCase() : p)).join(" ");
export const citation = (ref: Terms[number]["ref"]) => `${bookShort(ref.book)}, ch. ${ref.chapter}, ${ref.section}, p. ${ref.page}`;
