// Everything that can be graded without a model (ADR 0005): estimates against their bands,
// simulator invariants on the submitted design, which facts that matter were asked about, and how
// the design does against the reference solutions.
import { DesignGraph, SIM_LIMITS, type GradeResponse, type ScenarioHidden, type ScenarioPublic, type SimEngine } from "@/src/contracts";
import type { AiSession } from "./sessions";
import { verdictFor } from "./estimate";
import { referenceShares } from "./references";

export function codeGrade(sim: SimEngine, scenario: ScenarioPublic, hidden: ScenarioHidden, session: AiSession): GradeResponse["code"] {
  const values = session.estimates ?? {};
  // A missing estimate is a fail, not a skip: the scenario asked for it.
  const estimates = hidden.estimateBands.map((b) => ({ id: b.id, pass: typeof values[b.id] === "number" && verdictFor(values[b.id], b) === "ok" }));

  let invariantsPassed = 0;
  let invariantsTotal = 0;
  const graph = DesignGraph.parse(session.graph);
  for (const tc of scenario.testCases) {
    invariantsTotal += tc.invariants.length;
    // Same seed as the browser run, capped at the server's request budget so a route stays quick.
    const result = sim.simulate(graph, tc, { seed: tc.seed, maxRequests: SIM_LIMITS.server.maxRequests });
    invariantsPassed += result.invariants.filter((r) => r.pass).length;
  }

  const matter = new Set(hidden.facts.filter((f) => f.matters).map((f) => f.id));
  const asked = new Set(session.factsAsked);
  return {
    estimates,
    invariantsPassed,
    invariantsTotal,
    factsAsked: [...matter].filter((id) => asked.has(id)).length,
    factsThatMatter: matter.size,
    references: referenceShares(sim, scenario, graph),
  };
}
