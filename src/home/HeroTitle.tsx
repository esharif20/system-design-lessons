"use client";

import { useEffect, useState } from "react";
import SplitText from "@/src/ui/bits/SplitText";

const TEXT = "Design the system. Then run it.";

// Visible in the server HTML and with JS off. After hydration, and unless the visitor prefers reduced
// motion, SplitText replaces it once, as an enhancement.
export function HeroTitle() {
  const [split, setSplit] = useState(false);
  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setSplit(true);
  }, []);
  return split ? (
    <SplitText tag="h1" text={TEXT} className="home-h1" trigger="load" textAlign="left" splitType="words" effect="rise" />
  ) : (
    <h1 className="home-h1">{TEXT}</h1>
  );
}
