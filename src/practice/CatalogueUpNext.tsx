"use client";
// The one thing to do now and why it was picked, with the running totals beside it. What /today held.
import Link from "next/link";
import type { ReactNode } from "react";

export type Next = { problemId: string; title: string; seed: number; why: string; meta: string };
export type Totals = { solved: number; problems: number; approaches: number; due: number };

export const problemHref = (id: string, seed: number) => `/practice/${id}${seed ? `?seed=${seed}` : ""}`;

// `next` is null until this browser's progress has been read.
export function CatalogueUpNext({ next, totals, children }: { next: Next | null; totals: Totals; children?: ReactNode }) {
  return (
    <section aria-label="Up next" className="rounded-[10px] border border-grid-major bg-paper">
      <div className="grid gap-x-10 gap-y-5 p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center lg:px-6">
        <div className="min-h-36">
          <h2 className="t-label text-muted">Up next</h2>
          {next ? (
            <>
              <p className="t-h2 mt-1">{next.title}</p>
              <p className="t-ui mt-1 text-muted">{next.why.charAt(0).toUpperCase() + next.why.slice(1)}. {next.meta}</p>
              <Link href={problemHref(next.problemId, next.seed)} className="t-ui mt-3 inline-flex min-h-11 items-center rounded-lg bg-accent px-6 font-semibold text-paper shadow-[2px_2px_0_var(--ink)] transition-colors hover:bg-accent-hover">
                Start<span className="sr-only"> {next.title}</span>
              </Link>
            </>
          ) : (
            <p className="t-ui mt-2 text-muted">Looking at what you have practised…</p>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-6 md:gap-10">
          {[
            ["Solved", <><span className="num text-3xl">{totals.solved}</span> <span className="t-caption">of {totals.problems}</span></>],
            ["Approaches found", <span key="a" className="num text-3xl">{totals.approaches}</span>],
            ["Due for review", <span key="d" className={`num text-3xl ${totals.due ? "text-accent" : ""}`}>{totals.due}</span>],
          ].map(([label, value]) => (
            <div key={label as string} className="flex flex-col-reverse justify-end">
              <dt className="t-caption">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {children}
    </section>
  );
}
