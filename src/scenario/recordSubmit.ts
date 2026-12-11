// A submitted capstone is one attempt, recorded with its variant seed (GH-89 §3). Sim capstones are
// judged in the browser by the simulator; model capstones by the counted requirements, which live in
// hidden.json, so the server action that the Run step already uses marks them.
import type { DataModel, DesignGraph, TestCase } from "@/src/contracts";
import { recordCapstone, recordCapstoneResult } from "@/src/progress/recordCapstone";
import { checkModel } from "./modelCheck";
import type { VariantInfo } from "./variants";

type Submitted = { id: string; grading: "sim" | "model"; testCases: TestCase[]; variant?: VariantInfo };
type Deps = { sim: typeof recordCapstone; attempt: typeof recordCapstoneResult; check: typeof checkModel };

export async function recordSubmitted(s: Submitted, graph: DesignGraph, model: DataModel | null, deps: Deps = { sim: recordCapstone, attempt: recordCapstoneResult, check: checkModel }): Promise<void> {
  const base = s.variant?.baseId ?? s.id;
  const seed = s.variant?.seed ?? 1;
  if (s.grading !== "model") return deps.sim({ ...s, id: base }, graph, seed);
  if (!model) return deps.attempt(base, seed, false); // nothing stated, nothing met
  try {
    const { requirements } = await deps.check(s.id, model);
    deps.attempt(base, seed, requirements.length > 0 && requirements.every((r) => r.pass));
  } catch {
    // Offline or a server error says nothing about what the learner knows.
  }
}
