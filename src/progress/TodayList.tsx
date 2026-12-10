"use client";
// Today's practice. No scores or percentages: only what to do and why it was picked.
import Link from "next/link";
import { useEffect, useState } from "react";
import { snapshot, upload, type Snapshot } from "./client";
import { pickToday, type TodayItem, type TodayPattern, type TodayProblem } from "./today";

function Items({ title, items, empty }: { title: string; items: TodayItem[]; empty: string }) {
  return (
    <section aria-label={title}>
      <h2 className="t-h2">{title}</h2>
      {items.length === 0 ? (
        <p className="t-ui mt-2 text-muted">{empty}</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {items.map((i) => (
            <li key={i.problemId}>
              <Link href={`/practice/${i.problemId}${i.seed ? `?seed=${i.seed}` : ""}`} className="block rounded-[10px] border border-grid-major bg-paper p-4 transition-colors hover:border-ink">
                <span className="t-title block">{i.title}</span>
                <span className="t-caption mt-1 block">{i.patternTitle} · {i.why}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function TodayList({ patterns, problems }: { patterns: TodayPattern[]; problems: TodayProblem[] }) {
  const [state, setState] = useState<{ snap: Snapshot; items: TodayItem[] } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    snapshot()
      .then((snap) => live && setState({ snap, items: pickToday(patterns, snap.mastery, problems, new Date()) }))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [patterns, problems, version]);

  if (failed) return <p role="alert" className="t-ui text-bad">Today&rsquo;s list could not be worked out. Pick a problem from Practice instead.</p>;
  if (!state) return <p className="t-ui text-muted">Looking at what you have practised</p>;
  const { snap, items } = state;
  return (
    <div className="grid gap-8">
      {snap.offline && <p role="alert" className="t-ui text-bad">Your saved progress could not be loaded, so this list may be out of date.</p>}
      {snap.waiting > 0 && (
        <div className="rounded-[10px] border border-accent bg-paper p-4">
          <p className="t-ui">
            This browser has <span className="num">{snap.waiting}</span> {snap.waiting === 1 ? "attempt" : "attempts"} from before you signed in.
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={async () => {
              setUploading(true);
              await upload();
              setUploading(false);
              setVersion((v) => v + 1);
            }}
            className="mt-3 min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-paper disabled:opacity-50"
          >
            {uploading ? "Uploading" : "Add them to my account"}
          </button>
        </div>
      )}
      <Items title="Due for review" items={items.filter((i) => i.kind === "due")} empty="Nothing is due. Reviews appear here as they come round." />
      <Items title="Next up" items={items.filter((i) => i.kind === "next")} empty="Nothing new is ready yet. Solve the patterns before it first." />
      {!snap.signedIn && <p className="t-caption">Your progress is kept in this browser. Sign in with GitHub to keep it across devices.</p>}
    </div>
  );
}
