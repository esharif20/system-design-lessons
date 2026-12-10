// Applying a "Break it" probe (GH-57) to a design and a test case. Pure: the engine runs the result
// like any other design, in the browser Worker or in Node.
import type { ComponentType, DesignGraph, Probe, TestCase } from "@/src/contracts";

// The component types a probe needs on the board. A probe with none (a burst) runs on any design.
export function probeTargets(probe: Probe): ComponentType[] {
  return [...new Set([...probe.failures.map((f) => f.nodeType), ...probe.patch.map((p) => p.nodeType)])];
}

// The targets missing from this design; empty means the probe can run.
export function missingTargets(graph: DesignGraph, probe: Probe): ComponentType[] {
  const have = new Set(graph.nodes.map((n) => n.type));
  return probeTargets(probe).filter((t) => !have.has(t));
}

export function applyProbe(graph: DesignGraph, testCase: TestCase, probe: Probe): { graph: DesignGraph; testCase: TestCase } {
  const nodes = graph.nodes.map((n) => {
    const set = probe.patch.filter((p) => p.nodeType === n.type);
    return set.length ? { ...n, params: Object.assign({ ...n.params }, ...set.map((p) => p.params)) } : n;
  });
  const load = probe.burst ? { ...testCase.load, burst: probe.burst } : testCase.load;
  return {
    graph: { ...graph, nodes },
    // The probe's id keeps its results apart from the plain run's in the result cache.
    testCase: { ...testCase, id: `${testCase.id}+${probe.id}`, load, failures: [...testCase.failures, ...probe.failures] },
  };
}
