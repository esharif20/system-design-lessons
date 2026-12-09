"use client";

import CountUp from "@/src/ui/bits/CountUp";
import SplitText from "@/src/ui/bits/SplitText";
import { useProgress } from "./progress";

export function BookTitle({ title }: { title: string }) {
  return <SplitText text={title} tag="h1" className="text-4xl font-bold tracking-[-0.03em] sm:text-5xl" splitType="words" textAlign="left" trigger="load" />;
}

function Stat({ label, value, of }: { label: string; value: number; of?: number }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="num text-xl">
        <CountUp to={value} duration={1.2} />
        {of !== undefined && <span className="text-muted"> / {of}</span>}
      </div>
    </div>
  );
}

// Stars and scenarios done come from localStorage until accounts store them.
export function StatsStrip({ bookId, scenarios, chaptersLive, chapters, maxStars }: { bookId: string; scenarios: number; chaptersLive: number; chapters: number; maxStars: number }) {
  const { done, stars } = useProgress(bookId);
  return (
    <div className="flex gap-8 border-b-2 border-ink pb-3" aria-label="Book stats">
      <Stat label="Stars" value={stars} of={maxStars} />
      <Stat label="Scenarios done" value={done} of={scenarios} />
      <Stat label="Chapters live" value={chaptersLive} of={chapters} />
    </div>
  );
}
