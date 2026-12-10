"use client";

import Link from "next/link";
import { useProgress } from "@/src/book/progress";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";
import { BookCover } from "./BookCover";
import type { ShelfBook } from "./counts";

export type ChapterRow = { n: number; title: string; summary: string; live: boolean; href?: string };

// The books band: the cover on 4 columns, the chapter list and the reader's progress on 8.
function Book({ b, chapters }: { b: ShelfBook; chapters: ChapterRow[] }) {
  const { done } = useProgress(b.id);
  const coming = !b.href;
  const pct = b.scenarios ? Math.min(100, Math.round((done / b.scenarios) * 100)) : 0;
  const cover = <BookCover id={b.id} title={b.title} edition={b.edition} author={b.author} dim={coming} />;
  return (
    <article className="bk" data-coming={coming || undefined}>
      <div className="bk-cover">
        {coming ? cover : (
          <Link href={b.href!} aria-label={`Open ${b.title}`} className="bk-open">
            <SpotlightCard theme="light" className="!rounded-[10px] !p-0">{cover}</SpotlightCard>
            <span className="bk-open-cue">Open the book <span aria-hidden="true">→</span></span>
          </Link>
        )}
      </div>
      <div className="bk-main">
        <div className="bk-head">
          <h3>{b.title}</h3>
          <span className="bk-tag" data-tone={coming ? "soon" : "free"}>{coming ? "Coming" : "Free"}</span>
        </div>
        <p className="bk-sub">
          {coming ? "Chapters to follow" : <><span className="num">{b.live}</span> of <span className="num">{b.total}</span> chapters live</>}
        </p>
        {!coming && (
          <div className="bk-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${b.title} progress`}>
            <span><i style={{ transform: `scaleX(${pct / 100})` }} /></span>
            <p className="num">{done} / {b.scenarios} scenarios</p>
          </div>
        )}
        {chapters.length > 0 && (
          <ol className="bk-chapters">
            {chapters.map((c) => (
              <li key={c.n} data-live={c.live || undefined}>
                {c.href ? (
                  <Link href={c.href}><span className="num">{c.n}</span><span>{c.title}</span><em>{c.summary}</em></Link>
                ) : (
                  <div><span className="num">{c.n}</span><span>{c.title}</span></div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </article>
  );
}

export function Shelf({ books, chapters }: { books: ShelfBook[]; chapters: Record<string, ChapterRow[]> }) {
  return (
    <div className="bk-list">
      {books.map((b) => <Book key={b.id} b={b} chapters={chapters[b.id] ?? []} />)}
    </div>
  );
}
