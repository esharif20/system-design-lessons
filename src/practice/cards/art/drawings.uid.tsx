// GH-102: the drawing for the unique ID generator slice. Same family rules as drawings.tsx: a 120 by
// 80 grid, 8 clear round the edge, one accent group, no text.
import type { ReactNode } from "react";

const Key = ({ children }: { children: ReactNode }) => <g className="stroke-accent">{children}</g>;

export const UID_DRAWINGS: Record<string, ReactNode> = {
  // Three ticket rolls, each tearing off its own strip; one strip carries the mark that makes it its own.
  "slice.unique-id-generator.order-ids": (
    <>
      <path d="M14 16h24v16H14zM48 16h24v16H48zM82 16h24v16H82z" />
      <path d="M20 32v32h12V32M88 32v32h12V32" />
      <path d="M20 44h12M20 54h12M88 44h12M88 54h12" />
      <Key>
        <path d="M54 32v32h12V32M54 44h12M54 54h12M60 36v4" />
      </Key>
    </>
  ),
};
