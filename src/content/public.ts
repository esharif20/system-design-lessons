// What leaves the server for the browser. PageRef.page is a PDF index for the citation check; the
// owner's rule (ADR 0008 amendment, 9 Dec 2026) is that it is never shown, and anything sent to the
// browser can be read, so it is dropped here, at every exit: the chapter page's terms, the scenario
// view's concepts and the /reveal response.
import type { z } from "zod";
import type { PageRef as PageRefSchema, ScenarioPublic, Terms as TermsSchema } from "@/src/contracts";

type PageRef = z.infer<typeof PageRefSchema>;
type Terms = z.infer<typeof TermsSchema>;

export type PublicRef = Omit<PageRef, "page">;
export type PublicTerm = Omit<Terms[number], "ref"> & { ref: PublicRef };
export type PublicReference = Omit<ScenarioPublic["referenceSolutions"][number], "refs"> & { refs: PublicRef[] };

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropping page is the point
export const publicRef = ({ page: _page, ...ref }: PageRef): PublicRef => ref;
export const publicTerms = (terms: Terms): PublicTerm[] => terms.map((t) => ({ ...t, ref: publicRef(t.ref) }));
export const publicReferences = (refs: ScenarioPublic["referenceSolutions"]): PublicReference[] =>
  refs.map((r) => ({ ...r, refs: r.refs.map(publicRef) }));
