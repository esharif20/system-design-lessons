// GH-101: the drawings for the next three classic slices. Same family rules as drawings.tsx: a 120 by
// 80 grid, 8 clear round the edge, one accent group, no text. A separate file keeps the shared index
// to a one-line addition.
import type { ReactNode } from "react";

const Key = ({ children }: { children: ReactNode }) => <g className="stroke-accent">{children}</g>;

export const NEXT_DRAWINGS: Record<string, ReactNode> = {
  // Six shards sit round a ring; each takes the arc between its neighbours.
  "slice.consistent-hashing.write-wall": (
    <>
      <path d="M34 40a26 26 0 1 0 52 0a26 26 0 1 0-52 0" />
      <path d="M31 40a3 3 0 1 0 6 0a3 3 0 1 0-6 0M44 17.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M44 62.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M70 62.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M83 40a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
      <Key>
        <path d="M73 17.5A26 26 0 0 1 86 40M70 14.5a3 3 0 1 0 6 0a3 3 0 1 0-6 0" />
      </Key>
    </>
  ),
  // A row of small readings, and one tall spike where they all land together.
  "slice.metrics-monitoring.flush-burst": (
    <>
      <path d="M8 66h104" />
      <path d="M14 66v-8M24 66v-12M34 66v-8M44 66v-10M54 66v-8M92 66v-9M102 66v-7" />
      <Key>
        <path d="M72 66V16M65 24l7-8 7 8" />
      </Key>
    </>
  ),
  // A question splits in two: most take the short path, a few the long way round.
  "slice.ai-assistant.model-bill": (
    <>
      <path d="M12 40h28M40 40l20-18h48M40 40l20 18h20" />
      <path d="M80 58a10 10 0 1 0 20 0a10 10 0 1 0-20 0" />
      <Key>
        <path d="M100 22l8 0M102 16l6 6-6 6" />
      </Key>
    </>
  ),
};
