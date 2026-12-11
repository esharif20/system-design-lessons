"use client";

import Link from "next/link";
import DecryptedText from "@/src/ui/bits/DecryptedText";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";
import { ch01Map } from "@/content/ddia-1e/ch01/scenes/map";
import { ch02Map } from "@/content/ddia-1e/ch02/scenes/map";
import { ch03Map } from "@/content/ddia-1e/ch03/scenes/map";
import { ChapterMap, type MapSpec } from "@/src/scene/ChapterMap";
import type { ChapterCard } from "./chapters";

// Each live chapter's card shows the chapter at a glance, drawn with the lessons' own scene kit.
const MAPS: Record<number, MapSpec> = { 1: ch01Map, 2: ch02Map, 3: ch03Map };
// Chapter 1's map is squarer than 2:1, so on large screens a 2:1 box would leave it short of both sides.
const WIDE_BOX: Record<number, string> = { 1: "min-[120rem]:aspect-[16/9]" };

function MapPreview({ map }: { map: MapSpec }) {
  return (
    <figure className="scn-preview mt-5" data-preview={`ch${map.chapter}`}>
      <div className={`relative aspect-square bg-paper w-full overflow-hidden rounded-[10px] border border-grid-major sm:aspect-[2/1] ${WIDE_BOX[map.chapter] ?? ""}`}>
        <ChapterMap map={map} />
      </div>
      <figcaption className="mt-2 text-xs text-muted">
        {map.caption}
        {map.phoneNote && <span className="mt-1 block sm:hidden">{map.phoneNote}</span>}
      </figcaption>
    </figure>
  );
}

export function ChapterList({ chapters }: { chapters: ChapterCard[] }) {
  const liveChapters = chapters.filter((c) => c.live);
  const comingChapters = chapters.filter((c) => !c.live);

  return (
    <div className="flex flex-col gap-6">
      {liveChapters.map((c) => (
        // The title's link stretches over the whole card. The map sits above it, outside the anchor,
        // so hovering or tapping a block explains it instead of opening the chapter.
        <div key={c.n} className="group relative rounded-[10px]">
          <SpotlightCard
            theme="light"
            spotlightColor="#004add"
            intensity={0.14}
            borderGlow={0.45}
            spotlightSize={320}
            className="!rounded-[10px] !p-5 !shadow-none sm:!p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-[0.8125rem] font-medium text-accent">
                Chapter <span className="num">{c.n}</span>
              </span>
              <span className="rounded-full bg-[#f3faf5] px-2.5 py-0.5 text-[0.8125rem] font-semibold text-good">
                Live
              </span>
            </div>

            <h2 className="mt-3 text-balance font-[family-name:var(--font-display)] text-[1.875rem] font-normal leading-[1.1] tracking-[-0.02em] text-ink lg:text-[2.25rem]">
              <Link
                href={c.href!}
                className="after:absolute after:inset-0 after:rounded-[10px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
              >
                {c.title}
              </Link>
            </h2>
            <p className="mt-3 max-w-[36rem] text-base leading-relaxed text-muted text-pretty sm:text-[1.0625rem]">
              {c.summary}
            </p>

            {MAPS[c.n] && <MapPreview map={MAPS[c.n]} />}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted">
                {c.scenarios > 0 ? <>A step-by-step lesson and <span className="num font-medium text-ink">{c.scenarios}</span> practice {c.scenarios === 1 ? "scenario" : "scenarios"}</> : "A step-by-step lesson"}
              </span>
              <span className="font-semibold text-accent transition-transform group-hover:translate-x-0.5">
                Open chapter <span aria-hidden="true">→</span>
              </span>
            </div>
          </SpotlightCard>
        </div>
      ))}

      {comingChapters.length > 0 && (
        <section aria-labelledby="coming-chapters-heading" className="rounded-[10px] bg-paper p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="coming-chapters-heading" className="font-[family-name:var(--font-display)] text-2xl font-normal leading-tight text-ink">
              Coming chapters
            </h2>
            <span className="text-xs text-muted">
              <span className="num">{comingChapters.length}</span> chapters
            </span>
          </div>

          <ol className="mt-4 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {comingChapters.map((c) => (
              <li
                key={c.n}
                aria-disabled="true"
                className="flex items-baseline gap-3 text-ink"
              >
                <span className="num w-6 shrink-0 text-sm font-medium text-muted">{c.n}</span>
                <div className="min-w-0">
                  <h3 className="text-[0.9375rem] font-medium leading-snug text-ink">
                    <DecryptedText text={c.title} animateOn="hover" speed={40} />
                  </h3>
                  <p className="mt-0.5 text-sm leading-snug text-muted text-pretty">
                    {c.summary}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
