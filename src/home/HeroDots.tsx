"use client";

import DotGrid from "@/src/ui/bits/DotGrid";
import { useMedia } from "./useMedia";

// The cursor-reactive dot field behind the hero (React Bits DotGrid). Pointer devices with motion only:
// on touch there is no cursor to follow, and under reduced motion the graph paper alone is the backdrop.
export function HeroDots() {
  const on = useMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)");
  if (!on) return null;
  return (
    <div className="home-dots" aria-hidden="true">
      <DotGrid dotSize={3} gap={20} baseColor="#cdd6e3" activeColor="#004add" proximity={130} shockRadius={220} shockStrength={3} swell={0.9} glow={0.4} />
    </div>
  );
}
