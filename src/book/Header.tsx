"use client";

import { coverUrl } from "@/src/ui/covers";
import Link from "next/link";
import CountUp from "@/src/ui/bits/CountUp";
import SplitText from "@/src/ui/bits/SplitText";
import { useProgress } from "./progress";

export function BookTitle({ title }: { title: string }) {
  return (
    <SplitText
      text={title}
      tag="h1"
      className="text-balance font-[family-name:var(--font-display)] text-[1.875rem] font-normal leading-[1.06] tracking-[-0.02em] text-ink lg:text-[2.125rem]"
      splitType="words"
      textAlign="left"
      trigger="load"
    />
  );
}

function Stat({ label, value, of }: { label: string; value: number; of?: number }) {
  return (
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-muted">{label}</div>
      <div className="num mt-0.5 text-xl font-semibold text-ink">
        <CountUp to={value} duration={1.2} />
        {of !== undefined && <span className="text-muted"> / {of}</span>}
      </div>
    </div>
  );
}

// Stars and scenarios done come from localStorage until accounts store them.
export function StatsStrip({
  bookId,
  scenarios,
  chaptersLive,
  chapters,
  maxStars,
}: {
  bookId: string;
  scenarios: number;
  chaptersLive: number;
  chapters: number;
  maxStars: number;
}) {
  const { done, stars } = useProgress(bookId);
  return (
    <div className="grid grid-cols-3 gap-3" aria-label="Book stats">
      <Stat label="Stars" value={stars} of={maxStars} />
      <Stat label="Scenarios" value={done} of={scenarios} />
      <Stat label="Live" value={chaptersLive} of={chapters} />
    </div>
  );
}

export function BookSidebar({
  bookId,
  title,
  edition,
  author,
  scenarios,
  chaptersLive,
  chapters,
  maxStars,
  continueHref,
}: {
  bookId: string;
  title: string;
  edition: string;
  author: string;
  scenarios: number;
  chaptersLive: number;
  chapters: number;
  maxStars: number;
  continueHref?: string;
}) {
  const { done } = useProgress(bookId);
  const ctaLabel = done > 0 ? "Continue reading" : "Start chapter 1";

  return (
    <aside className="rounded-[10px] bg-paper p-4 sm:grid sm:grid-cols-[200px_minmax(0,1fr)] sm:items-stretch sm:gap-6 sm:p-5 lg:sticky lg:top-20 lg:block lg:p-6">
      {/* Typographic cover: compact strip on phone, portrait plate on tablet, top plate on desktop. */}
      <div className="flex flex-col justify-between border-b border-grid-major pb-5 sm:min-h-[240px] sm:border-b-0 sm:border-e sm:pb-0 sm:pe-6 lg:min-h-[200px] lg:border-e-0 lg:border-b lg:pe-0 lg:pb-6">
        <div className="flex items-center justify-between gap-2 text-[13px] font-medium text-muted">
          <span>{edition}</span>
          <span className="h-1 w-8 shrink-0 bg-accent" aria-hidden="true" />
        </div>
        <div className="mt-3 flex items-end gap-4 sm:mt-8 sm:block">
          {coverUrl(bookId) && (
            // eslint-disable-next-line @next/next/no-img-element -- a plain linked image; next/image would proxy it
            <img src={coverUrl(bookId)} alt={`Cover of ${title}`} className="aspect-[2/3] w-16 shrink-0 border border-ink object-cover sm:mb-5 sm:w-full sm:max-w-[180px] lg:max-w-[200px]" />
          )}
          <div>
            <BookTitle title={title} />
            {author && <p className="mt-2 text-sm text-muted">{author}</p>}
          </div>
        </div>
      </div>

      {/* Stats + primary action */}
      <div className="mt-4 flex flex-col justify-between gap-5 sm:mt-0 lg:mt-6">
        <div className="space-y-4">
          <p className="hidden text-sm leading-relaxed text-muted text-pretty sm:block">
            Step through visual system diagrams built on the real simulator, then design and test each scenario yourself.
          </p>
          <StatsStrip
            bookId={bookId}
            scenarios={scenarios}
            chaptersLive={chaptersLive}
            chapters={chapters}
            maxStars={maxStars}
          />
        </div>

        {continueHref && (
          <Link
            href={continueHref}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-accent px-5 py-2.5 text-sm font-semibold text-paper shadow-[2px_2px_0_0_#14181f] transition-[background-color,transform] hover:bg-accent-hover active:translate-y-px"
          >
            <span>{ctaLabel}</span>
            <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
    </aside>
  );
}
