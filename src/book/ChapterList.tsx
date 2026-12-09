"use client";

import Link from "next/link";
import DecryptedText from "@/src/ui/bits/DecryptedText";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";
import type { ChapterCard } from "./chapters";

function ScenePreviewPlaceholder() {
  return (
    <div
      className="paper-grid relative mt-5 flex aspect-[16/9] w-full flex-col justify-between overflow-hidden rounded-[10px] border border-grid-major p-4 sm:aspect-[21/9]"
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-md bg-paper px-2.5 py-1 text-[13px] font-semibold text-ink">
          Fan-out on write vs read
        </span>
        <span className="num shrink-0 whitespace-nowrap rounded-md bg-paper px-2.5 py-1 text-xs text-muted">
          5,820 reads/s
        </span>
      </div>

      {/* Static schematic silhouette marking where lane h mounts the looping step-3 scene thumbnail. */}
      <svg
        viewBox="0 0 420 110"
        fill="none"
        className="mx-auto my-auto h-20 w-full max-w-[380px] sm:h-24"
      >
        <path
          d="M96 55H172M248 55H324"
          stroke="#14181f"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <polygon points="168,51 176,55 168,59" fill="#14181f" />
        <polygon points="320,51 328,55 320,59" fill="#14181f" />

        <polygon points="56,30 96,46 56,62 16,46" fill="#fcfdff" stroke="#14181f" strokeWidth="1.5" />
        <polygon points="16,46 56,62 56,78 16,62" fill="#e9eef6" stroke="#14181f" strokeWidth="1.5" />
        <polygon points="96,46 56,62 56,78 96,62" fill="#d9e2ef" stroke="#14181f" strokeWidth="1.5" />

        <polygon points="210,26 250,42 210,58 170,42" fill="#edf3ff" stroke="#14181f" strokeWidth="1.5" />
        <polygon points="170,42 210,58 210,76 170,60" fill="#dbe6ff" stroke="#14181f" strokeWidth="1.5" />
        <polygon points="250,42 210,58 210,76 250,60" fill="#c7d8ff" stroke="#14181f" strokeWidth="1.5" />

        <polygon points="364,30 404,46 364,62 324,46" fill="#eef9f5" stroke="#14181f" strokeWidth="1.5" />
        <polygon points="324,46 364,62 364,78 324,62" fill="#d7f0e7" stroke="#14181f" strokeWidth="1.5" />
        <polygon points="404,46 364,62 364,78 404,62" fill="#bfe6d8" stroke="#14181f" strokeWidth="1.5" />
      </svg>

      <div className="flex items-center justify-between text-xs text-muted">
        <span>Interactive scene preview</span>
        <span>
          <span className="num">6</span> steps
        </span>
      </div>
    </div>
  );
}

export function ChapterList({
  chapters,
  scenarioCount = 2,
}: {
  chapters: ChapterCard[];
  scenarioCount?: number;
}) {
  const liveChapters = chapters.filter((c) => c.live);
  const comingChapters = chapters.filter((c) => !c.live);

  return (
    <div className="flex flex-col gap-6">
      {liveChapters.map((c) => (
        <Link
          key={c.n}
          href={c.href!}
          className="group block rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <SpotlightCard
            theme="light"
            spotlightColor="#004add"
            intensity={0.14}
            borderGlow={0.45}
            spotlightSize={320}
            className="!rounded-[10px] !p-5 !shadow-none sm:!p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-medium text-accent">
                Chapter <span className="num">{c.n}</span>
              </span>
              <span className="rounded-full bg-[#f3faf5] px-2.5 py-0.5 text-[13px] font-semibold text-good">
                Live
              </span>
            </div>

            <h2 className="mt-3 text-balance font-[family-name:var(--font-display)] text-[1.875rem] font-normal leading-[1.1] tracking-[-0.02em] text-ink lg:text-[2.25rem]">
              {c.title}
            </h2>
            <p className="mt-3 max-w-[36rem] text-base leading-relaxed text-muted text-pretty sm:text-[1.0625rem]">
              {c.summary}
            </p>

            <ScenePreviewPlaceholder />

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-muted">
                A step-by-step lesson and <span className="num font-medium text-ink">{scenarioCount}</span> simulator scenarios
              </span>
              <span className="font-semibold text-accent transition-transform group-hover:translate-x-0.5">
                Open chapter <span aria-hidden="true">→</span>
              </span>
            </div>
          </SpotlightCard>
        </Link>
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
                  <h3 className="text-[15px] font-medium leading-snug text-ink">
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
