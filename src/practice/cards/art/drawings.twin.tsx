// GH-106: the drawing for the player-profiles slice. Same family rules as drawings.tsx: a 120 by 80
// grid, 8 clear round the edge, one accent group, no text. It shows a crowd at a gate, nothing of the
// lesson: the pattern stays hidden until the run.
import type { ReactNode } from "react";

const Key = ({ children }: { children: ReactNode }) => <g className="stroke-accent">{children}</g>;

export const TWIN_DRAWINGS: Record<string, ReactNode> = {
  // A row of figures queueing at a gate; the one at the front holds a card up.
  "slice.player-profiles.launch-night": (
    <>
      <path d="M14 64h92M20 30a5 5 0 1 0 10 0a5 5 0 1 0-10 0M23 36v18M17 44h12M23 54l-4 10M23 54l4 10" />
      <path d="M44 30a5 5 0 1 0 10 0a5 5 0 1 0-10 0M49 36v18M43 44h12M49 54l-4 10M49 54l4 10" />
      <path d="M94 16v48M106 16v48M94 16h12" />
      <Key>
        <path d="M68 30a5 5 0 1 0 10 0a5 5 0 1 0-10 0M73 36v18M67 44h12M73 54l-4 10M73 54l4 10M80 40h8v8h-8z" />
      </Key>
    </>
  ),
};
