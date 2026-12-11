"use client";
// The patterns as one vertical path in prerequisite order. The ring is how well a pattern is known
// (said in words, never as a score); the dot says a review is due. Choosing one filters the list.
import Link from "next/link";
import type { Pattern } from "@/src/contracts";
import type { Row } from "./filter";
import { layout } from "./roadmap";

// Where each pattern is taught (lessonsFor, read on the server), first in reading order.
export type LearnIt = Record<string, { chapter: number; title: string; href: string } | undefined>;

const R = 11;
const LENGTH = 2 * Math.PI * R;

export const knowledge = (pKnown: number | undefined) => (pKnown === undefined ? "not practised yet" : pKnown < 0.4 ? "just started" : pKnown < 0.8 ? "getting there" : "well known");

function Ring({ value }: { value: number | undefined }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className="size-7 shrink-0 -rotate-90 rounded-full bg-paper">
      <circle cx="14" cy="14" r={R} fill="none" strokeWidth="3.5" className="stroke-grid-major" />
      {value !== undefined && <circle cx="14" cy="14" r={R} fill="none" strokeWidth="3.5" className="stroke-accent" strokeDasharray={`${value * LENGTH} ${LENGTH}`} />}
    </svg>
  );
}

type Props = {
  patterns: Pattern[];
  rows: Row[];
  known: Record<string, number>;
  selected: string;
  select: (pattern: string) => void;
  learn: LearnIt;
};

export function CataloguePath({ patterns, rows, known, selected, select, learn }: Props) {
  const order = layout(patterns).nodes.sort((a, b) => a.col - b.col || a.row - b.row);
  const live = order.filter((p) => rows.some((r) => r.pattern === p.id));
  const soon = order.filter((p) => !live.includes(p));
  const title = new Map(patterns.map((p) => [p.id, p.title.split(/[:,]/)[0].toLowerCase()]));
  const learnLink = (p: Pattern) => {
    const lesson = learn[p.id];
    return lesson && (
      <Link href={lesson.href} className="t-caption inline-flex min-h-11 shrink-0 items-center px-2 text-accent underline lg:min-h-8" aria-label={`Learn ${p.title} in chapter ${lesson.chapter}: ${lesson.title}`}>Learn it</Link>
    );
  };
  return (
    <section aria-labelledby="patterns-title">
      <h2 id="patterns-title" className="t-h3">Patterns</h2>
      <ol className="relative mt-3 grid">
        {/* The path itself, behind the rings. */}
        <span aria-hidden="true" className="absolute bottom-6 left-[1.375rem] top-6 w-px bg-faint" />
        {live.map((p) => {
          const mine = rows.filter((r) => r.pattern === p.id);
          const due = mine.some((r) => r.status === "due");
          const on = selected === p.id;
          return (
            <li key={p.id} className={`relative flex items-center gap-1 rounded-lg ${on ? "bg-[#e3e9f6]" : "hover:bg-[#e9edf4]"}`}>
              <button type="button" aria-pressed={on} onClick={() => select(on ? "" : p.id)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left">
                <Ring value={known[p.id]} />
                <span className="min-w-0">
                  <span className="t-ui block font-semibold leading-snug">{p.title}</span>
                  <span className="t-caption block">
                    <span className="num">{mine.filter((r) => r.solved).length}</span> of <span className="num">{mine.length}</span> solved
                    {due && <span className="ms-2 inline-flex items-center gap-1 font-medium text-accent"><span aria-hidden="true" className="size-2 rounded-full bg-accent" />Review due</span>}
                    <span className="sr-only">, {knowledge(known[p.id])}{p.needs.length ? `, builds on ${p.needs.map((n) => title.get(n)).join(" and ")}` : ""}</span>
                  </span>
                </span>
              </button>
              {learnLink(p)}
            </li>
          );
        })}
      </ol>
      {soon.length > 0 && (
        <details className="mt-2">
          <summary className="t-ui min-h-11 cursor-pointer py-2.5 text-muted"><span className="num">{soon.length}</span> more patterns coming soon</summary>
          <ul className="grid gap-1 ps-2">
            {soon.map((p) => (
              <li key={p.id} className="t-ui flex items-center justify-between gap-2 text-muted">
                {p.title}
                {learnLink(p)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
