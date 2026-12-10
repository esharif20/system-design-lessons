// What the browser gets for a scenario. References keep their graphs (the run drawer draws them as
// unlabelled ticks) but lose titles and explanations until after submit (GH-19 reveals them).
import type { ScenarioPublic } from "@/src/contracts";
import { publicRef, type PublicRef } from "@/src/content/public";
import type { Revisit } from "@/src/explainer/links";

export type ViewProbe = Omit<ScenarioPublic["probes"][number], "ref"> & { ref?: PublicRef };
export type ScenarioView = Omit<ScenarioPublic, "referenceSolutions" | "concepts" | "probes"> & {
  concepts: { term: string; ref: PublicRef }[];
  probes: ViewProbe[];
  references: { id: string; rank: number; graph: ScenarioPublic["referenceSolutions"][number]["graph"] }[];
  revisit?: Revisit[]; // where the lesson teaches each concept; added by the scenario page
};

export function toView(s: ScenarioPublic): ScenarioView {
  const { referenceSolutions, ...rest } = s;
  return { ...rest, concepts: rest.concepts.map((c) => ({ ...c, ref: publicRef(c.ref) })), probes: rest.probes.map((p) => ({ ...p, ref: p.ref && publicRef(p.ref) })), references: referenceSolutions.map((r) => ({ id: r.id, rank: r.rank, graph: r.graph })) };
}
