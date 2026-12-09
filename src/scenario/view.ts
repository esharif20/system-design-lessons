// What the browser gets for a scenario. References keep their graphs (the run drawer draws them as
// unlabelled ticks) but lose titles and explanations until after submit (GH-19 reveals them).
import type { ScenarioPublic } from "@/src/contracts";

export type ScenarioView = Omit<ScenarioPublic, "referenceSolutions"> & {
  references: { id: string; rank: number; graph: ScenarioPublic["referenceSolutions"][number]["graph"] }[];
};

export function toView(s: ScenarioPublic): ScenarioView {
  const { referenceSolutions, ...rest } = s;
  return { ...rest, references: referenceSolutions.map((r) => ({ id: r.id, rank: r.rank, graph: r.graph })) };
}
