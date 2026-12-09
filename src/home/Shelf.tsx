"use client";

import Link from "next/link";
import { useProgress } from "@/src/book/progress";
import { BookCover } from "./BookCover";
import type { ShelfBook } from "./counts";

function Card({ b }: { b: ShelfBook }) {
  const { done } = useProgress(b.id);
  const coming = !b.href;
  const scenarios = b.scenarios;
  const pct = scenarios ? Math.min(100, Math.round((done / scenarios) * 100)) : 0;
  const body = (
    <>
      <BookCover title={b.title} edition={b.edition} author={b.author} dim={coming} />
      <div className="mt-3 flex items-center gap-2">
        <h3 className="text-base font-semibold">{b.title}</h3>
        {coming ? (
          <span className="num border border-faint px-1.5 text-[11px] uppercase text-muted">Coming</span>
        ) : (
          <span className="num border border-good bg-good-bg px-1.5 text-[11px] uppercase text-good" style={{ background: "#f3faf5" }}>Free</span>
        )}
      </div>
      <p className="mt-1 text-sm text-muted">
        {coming ? "Chapters to follow" : <><span className="num">{b.live}</span> of <span className="num">{b.total}</span> chapters live</>}
      </p>
      {!coming && (
        <div className="mt-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`${b.title} progress`}>
          <div className="h-1 bg-grid-major"><div className="h-1 bg-accent transition-[width] duration-300" style={{ width: `${pct}%` }} /></div>
          <p className="num mt-1 text-xs text-muted">{done} / {scenarios} scenarios</p>
        </div>
      )}
    </>
  );
  return coming ? (
    <div className="opacity-80">{body}</div>
  ) : (
    <Link href={b.href!} className="group block transition-transform duration-200 hover:-translate-y-1">{body}</Link>
  );
}

export function Shelf({ books }: { books: ShelfBook[] }) {
  return (
    <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
      {books.map((b) => (
        <li key={b.id}><Card b={b} /></li>
      ))}
    </ul>
  );
}
