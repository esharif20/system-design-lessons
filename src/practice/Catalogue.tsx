"use client";
// The pattern roadmap and the filterable problem list, with this browser's solved counts.
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { Pattern } from "@/src/contracts";
import { filterProblems, TIER_LABEL, type Filter, type Summary } from "./filter";
import { parseProgress, readRaw, subscribe } from "./progress";
import { layout } from "./roadmap";

// Roadmap geometry in rem, so it grows with the root size on large screens like the rest of the page.
const W = 12.5;
const H = 6.25;
const GX = 2.25;
const GY = 0.75;

// Where each pattern is taught (lessonsFor, read on the server), first in reading order.
export type LearnIt = Record<string, { chapter: number; title: string; href: string } | undefined>;

export function Catalogue({ patterns, problems, learn = {} }: { patterns: Pattern[]; problems: Summary[]; learn?: LearnIt }) {
  const progress = parseProgress(useSyncExternalStore(subscribe, readRaw, () => null));
  const [filter, setFilter] = useState<Filter>({ pattern: "", tier: "", minutes: 0 });
  const map = useMemo(() => layout(patterns), [patterns]);
  const at = new Map(map.nodes.map((n) => [n.id, n]));
  const title = new Map(patterns.map((p) => [p.id, p.title]));
  const solved = new Set(progress.solved);
  const shown = filterProblems(problems, filter);

  const pick = (pattern: string) => {
    setFilter((f) => ({ ...f, pattern }));
    document.getElementById("problems")?.scrollIntoView({ block: "start" });
  };

  const card = (p: (typeof map.nodes)[number]) => {
    const mine = problems.filter((x) => x.pattern === p.id);
    const done = mine.filter((x) => solved.has(x.id)).length;
    const body = (
      <>
        <span className="t-ui block font-semibold leading-snug">{p.title}</span>
        <span className="t-caption mt-1 block">
          {mine.length === 0 ? "Coming soon" : <><span className="num">{done}</span> of <span className="num">{mine.length}</span> solved</>}
        </span>
        {p.needs.length > 0 && <span className="t-caption mt-1 block xl:sr-only">Builds on {p.needs.map((n) => title.get(n)!.split(/[:,]/)[0].toLowerCase()).join(" and ")}.</span>}
      </>
    );
    const box = "flex h-full w-full flex-col overflow-hidden rounded-lg border-[1.5px] px-3 py-2 text-left";
    const lesson = learn[p.id];
    // A link cannot sit inside the card's button, so the box holds both side by side in the flow.
    const learnIt = lesson && (
      <Link href={lesson.href} className="t-caption mt-auto self-start pt-1 text-accent underline" aria-label={`Learn ${p.title} in chapter ${lesson.chapter}: ${lesson.title}`}>Learn it</Link>
    );
    return mine.length ? (
      <div className={`${box} border-ink bg-paper transition-colors hover:border-accent hover:bg-[#eef0fb] ${done === mine.length ? "bg-[#eaf6ee]" : ""}`}>
        <button type="button" onClick={() => pick(p.id)} className="min-w-0 text-left">{body}</button>
        {learnIt}
      </div>
    ) : (
      <div className={`${box} border-dashed border-faint bg-paper`}>{body}{learnIt}</div>
    );
  };

  return (
    <>
      <section aria-labelledby="roadmap-title">
        <h2 id="roadmap-title" className="t-h2">Patterns</h2>
        <p className="t-ui mt-1 text-muted">Each pattern builds on the ones before it.</p>
        <div className="paper-grid mt-4 rounded-[10px] border border-grid-major p-4 xl:overflow-x-auto">
          {/* Wide screens: the graph. Narrower: the same cards in prerequisite order. */}
          <div className="relative mx-auto hidden xl:block" style={{ width: `${map.cols * (W + GX) - GX}rem`, height: `${map.rows * (H + GY) - GY}rem` }}>
            <svg aria-hidden="true" className="absolute inset-0 size-full text-muted" viewBox={`0 0 ${map.cols * (W + GX) - GX} ${map.rows * (H + GY) - GY}`} fill="none">
              {map.nodes.flatMap((p) =>
                p.needs.map((n) => {
                  const a = at.get(n)!;
                  const x1 = a.col * (W + GX) + W;
                  const y1 = a.row * (H + GY) + H / 2;
                  const x2 = p.col * (W + GX);
                  const y2 = p.row * (H + GY) + H / 2;
                  const mid = x2 - GX / 2;
                  return <path key={`${n}-${p.id}`} d={`M${x1} ${y1} C ${x1 + GX / 2} ${y1}, ${mid - GX / 2} ${y2}, ${x2} ${y2}`} stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />;
                }),
              )}
            </svg>
            {map.nodes.map((p) => (
              <div key={p.id} className="absolute" style={{ left: `${p.col * (W + GX)}rem`, top: `${p.row * (H + GY)}rem`, width: `${W}rem`, height: `${H}rem` }}>{card(p)}</div>
            ))}
          </div>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:hidden">
            {[...map.nodes].sort((a, b) => a.col - b.col || a.row - b.row).map((p) => <li key={p.id} className="min-h-24">{card(p)}</li>)}
          </ol>
        </div>
      </section>

      <section id="problems" aria-labelledby="problems-title" className="scroll-mt-16">
        <h2 id="problems-title" className="t-h2">Problems</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          {[
            { label: "Pattern", value: filter.pattern, set: (v: string) => setFilter({ ...filter, pattern: v }), options: patterns.filter((p) => problems.some((x) => x.pattern === p.id)).map((p) => [p.id, p.title]) },
            { label: "Tier", value: filter.tier, set: (v: string) => setFilter({ ...filter, tier: v }), options: Object.entries(TIER_LABEL) },
            { label: "Time", value: filter.minutes ? String(filter.minutes) : "", set: (v: string) => setFilter({ ...filter, minutes: Number(v) }), options: [["5", "5 minutes or less"], ["10", "10 minutes or less"]] },
          ].map((s) => (
            <label key={s.label} className="t-label grid gap-1">
              {s.label}
              <select value={s.value} onChange={(e) => s.set(e.target.value)} className="min-h-11 max-w-[min(20rem,85vw)] rounded-lg border border-grid-major bg-paper px-2 text-base font-normal sm:text-sm">
                <option value="">Any</option>
                {s.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          ))}
        </div>
        <ul className="mt-4 grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((p) => (
            <li key={p.id}>
              <Link href={`/practice/${p.id}`} className="flex h-full flex-col rounded-[10px] border border-grid-major bg-paper p-4 transition-colors hover:border-ink">
                <span className="t-title">{p.title}</span>
                <span className="t-caption mt-2">
                  {title.get(p.pattern as Pattern["id"])} · {TIER_LABEL[p.tier]} · <span className="num">{p.minutes}</span> minutes
                  {solved.has(p.id) && <strong className="ms-2 text-good">Solved</strong>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {shown.length === 0 && <p className="t-ui mt-4 text-muted">No problems match. Try fewer filters.</p>}
      </section>
    </>
  );
}
