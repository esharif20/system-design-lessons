// The patterns each chapter scenario exercises, so submitting one counts towards them. A scenario not
// listed is still logged, with no pattern.
import type { PatternId } from "@/src/contracts/problem";

export const CAPSTONE_PATTERNS: Record<string, PatternId[]> = {
  "ddia-1e.1.home-timeline": ["P4", "P3"],
  "ddia-1e.1.llm-latency-budget": ["P14", "P1"],
  "ddia-1e.2.graph-or-not": ["P5"],
  "ddia-1e.2.profile-store": ["P5"],
  "ddia-1e.2.schema-evolution": ["P15"],
};
