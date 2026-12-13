// Applying a "Break it" probe (GH-57) to a design and a test case. Pure: the engine runs the result
// like any other design, in the browser Worker or in Node.
import type { ComponentType, DesignGraph, Probe, TestCase } from "@/src/contracts";
import { failureTargets } from "./failures";

// The parts of a probe that change a run. The browser's copy has its page ref stripped; these
// functions never read it, so they take only what they use.
export type ProbeChange = Pick<Probe, "failures" | "patch" | "burst">;

// The component types a probe needs on the board. A probe with none (a burst) runs on any design.
export function probeTargets(probe: ProbeChange): ComponentType[] {
  return [...new Set([...probe.failures.map((f) => f.nodeType), ...probe.patch.map((p) => p.nodeType)])];
}

// The targets missing from this design; empty means the probe can run.
export function missingTargets(graph: DesignGraph, probe: ProbeChange): ComponentType[] {
  const have = new Set(graph.nodes.map((n) => n.type));
  // A failure aimed at one operation needs a box that operation reaches, not just one of the type.
  for (const f of probe.failures) if (f.op !== undefined && !failureTargets(graph, f).length) have.delete(f.nodeType);
  return probeTargets(probe).filter((t) => !have.has(t));
}

export function applyProbe(graph: DesignGraph, testCase: TestCase, probe: ProbeChange & Pick<Probe, "id">): { graph: DesignGraph; testCase: TestCase } {
  const nodes = graph.nodes.map((n) => {
    const set = probe.patch.filter((p) => p.nodeType === n.type);
    return set.length ? { ...n, params: Object.assign({ ...n.params }, ...set.map((p) => p.params)) } : n;
  });
  // A probe's burst replaces the case's; caseConflict keeps burst probes off cases that have one,
  // so in practice nothing is replaced. Failures add to the case's own.
  const load = probe.burst ? { ...testCase.load, burst: probe.burst } : testCase.load;
  return {
    graph: { ...graph, nodes },
    // The probe's id keeps its results apart from the plain run's in the result cache.
    testCase: { ...testCase, id: `${testCase.id}+${probe.id}`, load, failures: [...testCase.failures, ...probe.failures] },
  };
}

// The design's nodes a probe takes down (a "down" failure on their type) for part of the run.
export function downNodes(graph: DesignGraph, probe: ProbeChange): string[] {
  const ids = new Set(probe.failures.filter((f) => f.kind === "down").flatMap((f) => failureTargets(graph, f)));
  return graph.nodes.filter((n) => ids.has(n.id)).map((n) => n.id);
}

const typeName = (t: ComponentType) => t.replaceAll("_", " ").replace(/^llm/, "LLM");

// Why a probe is off on this test case, or null. A case that already breaks the same thing (its own
// load spike, or a failure on the probe's component type) would compare one break with two, and the
// probe's lesson is not about that; the drawer shows this reason instead.
export function caseConflict(graph: DesignGraph, testCase: TestCase, probe: ProbeChange): string | null {
  // A scheduled case is its own story (GH-96); a probe's event on top would blur what each one shows.
  if (testCase.schedule?.length) return "This test case already plays its own timeline";
  if (probe.burst && testCase.load.burst) return "This test case already has a load spike";
  const typeOf = (f: TestCase["failures"][number]) => graph.nodes.find((n) => n.id === f.nodeId)?.type ?? f.nodeType;
  // Two failures on one type clash, unless one is aimed at an operation and they hit different boxes.
  // One aimed at what a queue hands work to names no type, so only the boxes it hits can say.
  const clash = probe.failures.find((f) =>
    testCase.failures.some((g) => (g.fromQueue || typeOf(g) === f.nodeType) && ((f.op ?? g.op) === undefined || failureTargets(graph, f).some((id) => failureTargets(graph, g).includes(id)))),
  );
  return clash ? `This test case already has the ${typeName(clash.nodeType)} failing` : null;
}
