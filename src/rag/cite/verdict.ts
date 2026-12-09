// The citation verdict for one claim, decided in code from the judge's answer and the index, so the
// model only says whether the passages support the claim (GH-33, ADR 0008 amendment: public
// citations are by section; the PDF page is checked internally).
import type { Claim } from "./extract";

// unjudged: the judge gave no usable answer, so the claim is unchecked; it fails the run.
// ours: content flagged as our own; reported, never judged, never failing.
export type Verdict = "supported" | "not_a_claim" | "ours" | "unsupported" | "wrong_section" | "wrong_page" | "unjudged";
export const FAILING: Verdict[] = ["unsupported", "wrong_section", "wrong_page", "unjudged"];
// factual: false when the text only narrates the diagram or speaks to the learner.
export type Judgement = { factual?: boolean; supported: boolean; supportingIds: string[]; numbersMatch: boolean | null };
export type EvidenceRef = { id: string; section: string; pageStart: number; pageEnd: number };

export const sectionKey = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

// A citation may give a heading's title without its subtitle: "Evolvability" for
// "Evolvability: Making Change Easy".
export const sameSection = (indexedKey: string, citedKey: string) => indexedKey === citedKey || indexedKey.split(":")[0].trim() === citedKey;

// `sections`: each indexed section of the claim's chapter, by sectionKey, with its PDF page range.
export function decide(claim: Claim, j: Judgement, evidence: EvidenceRef[], sections: Map<string, { pageStart: number; pageEnd: number }>): { verdict: Verdict; pages: number[] } {
  const support = evidence.filter((e) => j.supportingIds.includes(e.id));
  const pages = [...new Set(support.flatMap((e) => [e.pageStart, e.pageEnd]))].sort((a, b) => a - b);
  if (j.factual === false) return { verdict: "not_a_claim", pages: [] };
  if (!j.supported || support.length === 0) return { verdict: "unsupported", pages };
  if (claim.kind === "number" && j.numbersMatch === false) return { verdict: "unsupported", pages };
  const cited = claim.ref?.section ? sectionKey(claim.ref.section) : undefined;
  if (cited !== undefined) {
    const range = [...sections].find(([k]) => sameSection(k, cited))?.[1];
    if (!range || !support.some((e) => sameSection(sectionKey(e.section), cited))) return { verdict: "wrong_section", pages };
    if (claim.ref?.page !== undefined && (claim.ref.page < range.pageStart || claim.ref.page > range.pageEnd)) return { verdict: "wrong_page", pages };
  }
  return { verdict: "supported", pages };
}
