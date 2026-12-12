// What the browser gets for a scenario. References keep their graphs (the run drawer draws them as
// unlabelled ticks) but lose titles and explanations until after submit (GH-19 reveals them). So do the
// names of the boxes only the review checks (GH-115): they would give the design away.
import type { ScenarioPublic } from "@/src/contracts";
import { publicRef, type PublicRef } from "@/src/content/public";
import type { Revisit } from "@/src/explainer/links";
import { variantInfo, type VariantInfo } from "./variants";

export type ViewProbe = Omit<ScenarioPublic["probes"][number], "ref"> & { ref?: PublicRef };
export type ScenarioView = Omit<ScenarioPublic, "referenceSolutions" | "concepts" | "probes" | "reviewOnly"> & {
  concepts: { term: string; ref: PublicRef }[];
  probes: ViewProbe[];
  references: { id: string; rank: number; graph: ScenarioPublic["referenceSolutions"][number]["graph"] }[];
  revisit?: Revisit[]; // where the lesson teaches each concept; added by the scenario page
  revealLine?: string; // GH-106: a disguised twin names the lesson it taught, shown once the references are
  variant?: VariantInfo; // GH-89: the seeded variant in play, for capstones that have knobs
};

export function toView(s: ScenarioPublic): ScenarioView {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- dropping reviewOnly is the point
  const { referenceSolutions, reviewOnly: _reviewOnly, ...rest } = s;
  const variant = variantInfo(s.id);
  return { ...rest, ...(variant && { variant }), concepts: rest.concepts.map((c) => ({ ...c, ref: publicRef(c.ref) })), probes: rest.probes.map((p) => ({ ...p, ref: p.ref && publicRef(p.ref) })), references: referenceSolutions.map((r) => ({ id: r.id, rank: r.rank, graph: r.graph })) };
}

// "This was the URL shortener's lesson: Cache the hot links." Built on the server from the slice the
// disguise points at, so the twin's own files never carry the name.
export function revealLineFor(product: string, lesson: string): string {
  return `This was the ${product}'s lesson: ${lesson}.`;
}
