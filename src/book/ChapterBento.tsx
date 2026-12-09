"use client";

import DecryptedText from "@/src/ui/bits/DecryptedText";
import MagicBento, { type MagicBentoItem } from "@/src/ui/bits/MagicBento";
import type { ChapterCard } from "./chapters";

const num = (n: number) => String(n).padStart(2, "0");

function toItem(c: ChapterCard): MagicBentoItem {
  if (c.live) {
    return {
      id: c.n,
      href: c.href,
      colSpan: 2,
      rowSpan: 2,
      content: (
        <div className="flex h-full flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="num text-sm text-[color:var(--mb-accent,#004add)]">Chapter {num(c.n)}</span>
            <span className="num border border-[#15803d] px-1.5 text-[11px] uppercase text-[#15803d]">Live</span>
          </div>
          <div>
            <h3 className="text-3xl font-bold leading-[1.05] tracking-[-0.03em]">{c.title}</h3>
            <p className="mt-3 text-sm opacity-70">Explainer with live diagrams, then two scenarios against the simulator.</p>
          </div>
        </div>
      ),
    };
  }
  return {
    id: c.n,
    content: (
      <div className="flex h-full flex-col justify-between opacity-70" aria-disabled="true">
        <span className="num text-sm">Chapter {num(c.n)}</span>
        <div>
          <h3 className="text-base font-semibold leading-tight">
            <DecryptedText text={c.title} animateOn="hover" speed={40} />
          </h3>
          <p className="num mt-1 text-[11px] uppercase">Coming</p>
        </div>
      </div>
    ),
  };
}

export function ChapterBento({ chapters }: { chapters: ChapterCard[] }) {
  return (
    <MagicBento items={chapters.map(toItem)} theme="light" columns={4} rowHeight={130} gap={12} radius={0} glowColor="0, 74, 221" enableSpotlight enableBorderGlow textAutoHide={false} />
  );
}
