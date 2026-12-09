"use client";

import { useSyncExternalStore } from "react";
import SplitText from "@/src/ui/bits/SplitText";

const TEXT = "Design the system. Then run it.";

// Visible in the server HTML and with JS off. After hydration, and unless the visitor prefers reduced
// motion, SplitText replaces it once, as an enhancement.
export function HeroTitle() {
  // false on the server and during hydration; after hydration, true unless motion is reduced.
  const split = useSyncExternalStore(
    () => () => {},
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  return split ? (
    <SplitText tag="h1" text={TEXT} className="home-h1" trigger="load" textAlign="left" splitType="words" effect="rise" />
  ) : (
    <h1 className="home-h1">{TEXT}</h1>
  );
}
