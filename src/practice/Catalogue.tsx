"use client";
import { primary } from "@/src/ui/Button";
// The Practice index: what to do next, the pattern path, and every problem with its status. Filters
// live in the URL; progress comes from this browser and, signed in, from the server once a visit.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Pattern } from "@/src/contracts";
import { snapshot, upload, type Snapshot } from "@/src/progress/client";
import { read } from "@/src/progress/store";
import { pickToday } from "@/src/progress/today";
import { CATEGORY } from "./cards/category";
import { ProblemCards } from "./cards/ProblemCards";
import { readView, saveView, subscribeView, type View } from "./cards/view";
import { CatalogueFilters } from "./CatalogueFilters";
import { CataloguePath, type LearnIt } from "./CataloguePath";
import { CatalogueUpNext, problemHref, type Next } from "./CatalogueUpNext";
import { GUIDED_HREF } from "@/src/home/loop";
import { FORMAT_LABEL, isSolved, matches, NO_FILTER, parseFilter, STATUS_LABEL, statusOf, systemStatus, TIER_LABEL, toQuery, type Filter, type Row, type Status, type Summary, type System } from "./filter";
import { parseProgress, readRaw, subscribe } from "./progress";

type Props = { patterns: Pattern[]; problems: Summary[]; systems?: System[]; learn?: LearnIt };

// The URL is only known in the browser, so the prerendered page shows the unfiltered list.
export function Catalogue(props: Props) {
  return (
    <Suspense fallback={<Index {...props} filter={NO_FILTER} />}>
      <FromUrl {...props} />
    </Suspense>
  );
}

function FromUrl(props: Props) {
  return <Index {...props} filter={parseFilter(useSearchParams())} />;
}

const STATUS_STYLE: Record<Status, { text: string; dot: string }> = {
  due: { text: "font-semibold text-accent", dot: "bg-accent" },
  tried: { text: "text-gold", dot: "border-2 border-gold" },
  solved: { text: "font-semibold text-good", dot: "bg-good" },
  new: { text: "text-muted", dot: "border border-faint" },
};

type Seen = { snap: Snapshot; last: Record<string, boolean>; now: Date };

function Index({ patterns, problems, systems = [], learn = {}, filter }: Props & { filter: Filter }) {
  const progress = parseProgress(useSyncExternalStore(subscribe, readRaw, () => null));
  const [seen, setSeen] = useState<Seen | null>(null);
  const [version, setVersion] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [view, setView] = useState<"problems" | "map">("problems"); // phones show one at a time
  const [sheet, setSheet] = useState(false);
  const layout = useSyncExternalStore<View>(subscribeView, readView, () => "cards");

  useEffect(() => {
    let live = true;
    // snapshot() settles with what it has even when the server cannot be reached.
    void snapshot().then((snap) => live && setSeen({ snap, last: read(window.localStorage).failed, now: new Date() }));
    return () => {
      live = false;
    };
  }, [version]);

  const title = useMemo(() => new Map<string, string>(patterns.map((p) => [p.id, p.title])), [patterns]);
  const picks = useMemo(() => (seen ? pickToday(patterns, seen.snap.mastery, problems, seen.now, Infinity) : []), [seen, patterns, problems]);
  const due = new Map(picks.filter((p) => p.kind === "due").map((p) => [p.problemId, p.seed]));
  const dueIds = new Set(due.keys());
  const rows: Row[] = problems.map((p) => ({ ...p, status: statusOf(p.id, dueIds, progress, seen?.last ?? {}), solved: isSolved(p.id, progress, seen?.last ?? {}) }));
  const shown = rows.filter((p) => matches(p, filter));
  const numberOf = new Map(problems.map((p, i) => [p.id, i + 1]));
  const real = systems.map((s) => ({ ...s, status: systemStatus(s.id, seen?.last ?? {}) }));
  const found = (p: Summary) => p.approaches.filter((a) => progress.seen[p.id]?.includes(a)).length;

  const meta = (p: Summary) => `${title.get(p.pattern)} · ${TIER_LABEL[p.tier]} · ${p.minutes} minutes`;
  let next: Next | null = null;
  if (seen) {
    const pick = picks[0];
    // Nothing practised yet: say it is a place to start, not that a pattern is "weakest".
    const first = !Object.keys(seen.snap.mastery).length && !rows.some((r) => r.status !== "new");
    const row = rows.find((r) => r.id === pick?.problemId) ?? rows.find((r) => !r.solved) ?? rows[0];
    if (row) next = { problemId: row.id, title: row.title, seed: pick?.seed ?? 0, why: first && row.tier === "warmup" ? "a warm-up to start with" : (pick?.why ?? "nothing is due, so here is one to try"), meta: meta(row) };
  }
  const totals = { solved: rows.filter((r) => r.solved).length, problems: rows.length, approaches: rows.reduce((n, p) => n + found(p), 0), due: due.size };

  // Next keeps useSearchParams in step with replaceState; back leaves the page rather than unfiltering.
  const set = (key: keyof Filter, value: string) => window.history.replaceState(null, "", `${window.location.pathname}${toQuery({ ...filter, [key]: value })}`);
  const clear = () => window.history.replaceState(null, "", window.location.pathname);
  const chosen = Object.values(filter).filter(Boolean).length;
  const known = Object.fromEntries(Object.values(seen?.snap.mastery ?? {}).map((m) => [m.patternId, m.pKnown]));

  return (
    <div className="grid gap-8">
      <div className="grid gap-3">
        <CatalogueUpNext next={next} totals={totals}>
          {seen && (seen.snap.offline || seen.snap.waiting > 0 || !seen.snap.signedIn) && (
            <div className="grid gap-2 border-t border-grid-major px-5 py-3 lg:px-6">
              {seen.snap.offline && <p role="alert" className="t-ui text-bad">Your saved progress could not be loaded, so this may be out of date.</p>}
              {seen.snap.waiting > 0 && (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="t-ui">This browser has <span className="num">{seen.snap.waiting}</span> {seen.snap.waiting === 1 ? "attempt" : "attempts"} from before you signed in.</p>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={async () => {
                      setUploading(true);
                      await upload();
                      setUploading(false);
                      setVersion((v) => v + 1);
                    }}
                    className="t-label min-h-11 rounded-lg border border-ink px-4 disabled:opacity-50 lg:min-h-9"
                  >
                    {uploading ? "Uploading…" : "Add them to my account"}
                  </button>
                </div>
              )}
              {!seen.snap.signedIn && <p className="t-caption">Your progress is kept in this browser. Sign in with GitHub to keep it across devices.</p>}
            </div>
          )}
        </CatalogueUpNext>
      </div>

      {real.length > 0 && (
        <section aria-labelledby="systems-title" className="grid gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h2 id="systems-title" className="t-h3">Real systems</h2>
            <Link href={GUIDED_HREF} className="t-label me-auto inline-flex min-h-11 items-center text-accent underline lg:min-h-8">New here? Guided first run</Link>
            <Link href="/practice/slices" className="t-label inline-flex min-h-11 items-center text-accent underline lg:min-h-8">All levels and build mode</Link>
          </div>
          <ProblemCards
            label="Real system cards"
            rows={real}
            numberOf={new Map(real.map((s, i) => [s.id, i + 1]))}
            category={(s) => s.product}
            href={(id) => real.find((s) => s.id === id)!.href}
            upNext={seen ? real.find((s) => s.status !== "solved")?.id : undefined}
          />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] lg:gap-8 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div role="group" aria-label="Show" className="grid grid-cols-2 gap-1 rounded-lg bg-[#e4e8f0] p-1 lg:hidden">
          {(["problems", "map"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className="t-label min-h-10 rounded-md aria-pressed:bg-paper">
              {v === "problems" ? "Problems" : "Map"}
            </button>
          ))}
        </div>

        <div className={`${view === "map" ? "" : "hidden"} lg:block`}>
          <CataloguePath patterns={patterns} rows={rows} known={known} selected={filter.pattern} learn={learn} select={(p) => (set("pattern", p), setView("problems"))} />
        </div>

        <section aria-labelledby="problems-title" className={`${view === "problems" ? "" : "hidden"} min-w-0 lg:block`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="problems-title" className="t-h3">{filter.pattern ? title.get(filter.pattern) : "Problems"}</h2>
            <div className="flex items-center gap-2">
              <div role="group" aria-label="Layout" className="flex gap-1 rounded-lg bg-[#e4e8f0] p-1">
                {(["cards", "list"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={layout === v} onClick={() => saveView(v)} className="t-label min-h-9 rounded-md px-3 aria-pressed:bg-paper lg:min-h-7">
                    {v === "cards" ? "Cards" : "List"}
                  </button>
                ))}
              </div>
              {chosen > 0 && <button type="button" onClick={clear} className="t-label min-h-11 px-2 text-accent underline lg:min-h-8">Clear filters</button>}
              <button type="button" aria-haspopup="dialog" onClick={() => setSheet(true)} className="t-label min-h-11 rounded-lg border border-grid-major bg-paper px-4 lg:hidden">
                Filters{chosen > 0 && <span className="num"> ({chosen})</span>}
              </button>
            </div>
          </div>
          <div className="mt-3 hidden lg:block"><CatalogueFilters rows={rows} filter={filter} set={set} /></div>
          {sheet && (
            <dialog
              aria-label="Filters"
              ref={(d) => {
                if (d && !d.open) {
                  if (d.showModal) d.showModal();
                  else d.setAttribute("open", "");
                }
              }}
              onClose={() => setSheet(false)}
              className="mx-0 mb-0 mt-auto max-h-[80dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-paper p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink backdrop:bg-ink/40"
            >
              <CatalogueFilters rows={rows} filter={filter} set={set} />
              <button type="button" onClick={() => setSheet(false)} className={primary("md", "mt-4 w-full")}>
                Show <span className="num">{shown.length}</span> {shown.length === 1 ? "problem" : "problems"}
              </button>
            </dialog>
          )}

          {layout === "cards" ? (
            <div className="mt-3">
              <ProblemCards rows={shown} numberOf={numberOf} category={(p) => CATEGORY[p.pattern]} href={(id) => problemHref(id, due.get(id) ?? 0)} upNext={next?.problemId} />
              {shown.length === 0 && <p className="t-ui rounded-[10px] border border-grid-major bg-paper p-4 text-muted">No problems match. Try fewer filters.</p>}
            </div>
          ) : (
            <div className="mt-3 overflow-hidden rounded-[10px] border border-grid-major bg-paper">
              <table className="w-full border-collapse text-left">
                <thead className="t-caption">
                  <tr className="border-b border-grid-major [&>th]:px-3 [&>th]:py-2 [&>th]:font-normal">
                    <th scope="col" className="w-20 md:w-24">Status</th>
                    <th scope="col">Problem</th>
                    <th scope="col" className="hidden xl:table-cell">Pattern</th>
                    <th scope="col" className="hidden md:table-cell">Format</th>
                    <th scope="col" className="hidden md:table-cell">Tier</th>
                    <th scope="col" className="hidden text-right md:table-cell">Minutes</th>
                    <th scope="col" className="hidden text-right md:table-cell">Approaches seen</th>
                  </tr>
                </thead>
                <tbody className="t-ui">
                  {shown.map((p) => (
                    <tr key={p.id} className="border-b border-grid-fine last:border-0 hover:bg-[#f6f8fc] [&>td]:px-3 [&>td]:py-1.5">
                      <td className={`whitespace-nowrap ${STATUS_STYLE[p.status].text}`}>
                        <span aria-hidden="true" className={`me-2 inline-block size-2 rounded-full ${STATUS_STYLE[p.status].dot}`} />
                        {STATUS_LABEL[p.status]}
                      </td>
                      <td>
                        <Link href={problemHref(p.id, due.get(p.id) ?? 0)} className="flex min-h-11 flex-col justify-center font-semibold hover:text-accent">
                          {p.title}
                          <span className="t-caption font-normal xl:hidden">
                            {title.get(p.pattern)}
                            <span className="md:hidden"> · {FORMAT_LABEL[p.format]} · {TIER_LABEL[p.tier]} · {p.minutes} min</span>
                          </span>
                        </Link>
                      </td>
                      <td className="t-caption hidden xl:table-cell">{title.get(p.pattern)}</td>
                      <td className="hidden md:table-cell">{FORMAT_LABEL[p.format]}</td>
                      <td className="hidden whitespace-nowrap md:table-cell">{TIER_LABEL[p.tier]}</td>
                      <td className="num hidden text-right md:table-cell">{p.minutes}</td>
                      <td className="hidden whitespace-nowrap text-right md:table-cell">
                        {p.approaches.length ? <><span className="num">{found(p)}</span> of <span className="num">{p.approaches.length}</span></> : <span className="text-muted">–</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && <p className="t-ui p-4 text-muted">No problems match. Try fewer filters.</p>}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
