// The simulator engine. Pure TypeScript with no imports beyond src/contracts: it runs in the browser
// Worker (src/sim/worker.ts) and in Node for the reviewer's run_simulation tool.
import type { SimEngine } from "@/src/contracts";
import { analyse } from "./analytical";
import { simulate } from "./des";
import { compareDesigns, monteCarlo } from "./montecarlo";

export const engine: SimEngine = {
  analyse: (graph, testCase) => analyse(graph, testCase),
  simulate: (graph, testCase, opts) => simulate(graph, testCase, opts),
  monteCarlo: (graph, testCase, opts) => monteCarlo(graph, testCase, opts),
  compareDesigns: (designs, testCase, opts) => compareDesigns(designs, testCase, opts),
};
export const simEngine = engine;
export default engine;

export { analyse, simulate, monteCarlo, compareDesigns };
export { ROLE, type Role } from "./catalogue";
export { unservedOps, type Unserved } from "./noroute";
export { CATALOGUE, PROTOCOL_RTT_MS, getProfile, allProfiles, type Profile, type Range } from "./catalogue";
export { mulberry32, stream, hash32, type Rng } from "./rng";
export { erlangC, erlangB, mmcResponseQuantile } from "./queueing";
