// Neon labs review #4: a term's trailing punctuation never wraps onto the next line on its own.
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { Terms } from "@/src/explainer/parse";
import { Prose } from "./Prose";

const terms = [{ term: "memtable", definitionMd: "Writes held in memory.", ref: { book: "ddia-1e", chapter: 3, page: 1, section: "SSTables and LSM-Trees" } }] as unknown as Terms;

it("keeps punctuation after a term with the term", () => {
  const html = renderToStaticMarkup(<Prose md="Compaction (**memtable**, SSTables) is not modelled." terms={terms} />);
  expect(html).toMatch(/<span class="whitespace-nowrap"><span class="group relative inline-block"[\s\S]*?memtable[\s\S]*?<\/span><\/span>,<\/span>/);
});
