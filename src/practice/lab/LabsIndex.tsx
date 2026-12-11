"use client";
// The /labs page body: both labs in free play, each with three guided challenges. A challenge is
// solved on seeded counts or on the plan Postgres chose, and remembered on this device.
import { useCallback, useEffect, useState } from "react";
import { CACHE_CHALLENGES, LSM_CHALLENGES, LSM_FREE, PG_CHALLENGES, type CacheOutcome } from "@/src/labs/challenges";
import type { LsmCounters } from "@/src/labs/lsm";
import { LsmLab } from "./LsmLab";
import type { Explained } from "@/src/labs/pg";
import { CacheLab } from "./CacheLab";
import { PgLab, type PgQuery } from "./PgLab";
import type { CacheRun } from "./useCacheRun";

const SOLVED = "labs:solved";
const FREE = "free";

export const FREE_TRAFFIC = { keyspace: 100_000, skew: 1 };
export const FREE_PG = { table: "orders", rows: 200_000, query: "SELECT id, total_pence FROM orders WHERE customer_id = 42", indexes: ["CREATE INDEX orders_customer ON orders (customer_id)"] };
export const FREE_QUERIES: PgQuery[] = [
  { label: "One customer's orders", sql: FREE_PG.query },
  { label: "One customer's orders, newest first", sql: "SELECT created_at, total_pence FROM orders WHERE customer_id = 42 ORDER BY created_at DESC" },
  { label: "Orders on one day", sql: "SELECT id, customer_id FROM orders WHERE created_at = date '2025-03-01'" },
  { label: "Orders over £99", sql: "SELECT id FROM orders WHERE total_pence > 9900" },
];

function useSolved() {
  const [solved, setSolved] = useState<string[]>([]);
  useEffect(() => {
    try {
      setSolved(JSON.parse(localStorage.getItem(SOLVED) ?? "[]"));
    } catch {}
  }, []);
  const mark = useCallback((id: string) => {
    setSolved((s) => {
      if (s.includes(id)) return s;
      const next = [...s, id];
      try {
        localStorage.setItem(SOLVED, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  return { solved, mark };
}

export function LabsIndex() {
  const { solved, mark } = useSolved();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-12">
      <CacheSection solved={solved} mark={mark} />
      <PgSection solved={solved} mark={mark} />
      <LsmSection solved={solved} mark={mark} />
    </div>
  );
}

type Tab = { id: string; title: string };
function Tabs({ label, tabs, current, solved, onPick }: { label: string; tabs: Tab[]; current: string; solved: string[]; onPick: (id: string) => void }) {
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-grid-major">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          aria-selected={current === t.id}
          onClick={() => onPick(t.id)}
          className={`-mb-px flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium transition-colors ${current === t.id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
        >
          {t.title}
          {solved.includes(t.id) && <span aria-label="solved" className="text-good">✓</span>}
        </button>
      ))}
    </div>
  );
}

function Brief({ brief, done }: { brief: string; done: string | null }) {
  return (
    <div className="grid gap-2">
      <p className="t-body max-w-[65ch] text-ink">{brief}</p>
      <div aria-live="polite">
        {done && (
          <p className="t-ui max-w-[75ch] rounded-lg border border-good/30 bg-[var(--good-bg)] p-3 text-ink starting:opacity-0 transition-opacity duration-300">
            <span className="me-1.5 font-semibold text-good">Solved.</span>
            {done}
          </p>
        )}
      </div>
    </div>
  );
}

function CacheSection({ solved, mark }: { solved: string[]; mark: (id: string) => void }) {
  const [tab, setTab] = useState(FREE);
  const [done, setDone] = useState<string | null>(null);
  const challenge = CACHE_CHALLENGES.find((c) => c.id === tab);
  const onRun = useCallback(
    (run: CacheRun) => {
      if (!challenge) return;
      const o: CacheOutcome = { input: run.input, result: run.trace.result, others: run.others };
      if (challenge.passed(o)) {
        setDone(challenge.done(o));
        mark(challenge.id);
      } else setDone(null);
    },
    [challenge, mark],
  );
  return (
    <section aria-labelledby="cache-lab" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h2 id="cache-lab" className="t-h3">Cache eviction</h2>
        <p className="t-ui mt-1 max-w-[70ch] text-muted">A cache holds some keys and evicts one when it is full. Replay 200,000 seeded reads through LRU, LFU or FIFO and watch what the hit rate really is for a size, rather than assuming one.</p>
      </div>
      <Tabs label="Cache lab" tabs={[{ id: FREE, title: "Free play" }, ...CACHE_CHALLENGES]} current={tab} solved={solved} onPick={(id) => { setTab(id); setDone(null); }} />
      {challenge && <Brief brief={challenge.brief} done={done} />}
      <CacheLab key={tab} traffic={challenge?.traffic ?? FREE_TRAFFIC} target={challenge?.target} initial={challenge?.initial} guided={!challenge} onRun={onRun} title={challenge ? challenge.title : "Free play"} />
    </section>
  );
}

function PgSection({ solved, mark }: { solved: string[]; mark: (id: string) => void }) {
  const [tab, setTab] = useState(FREE);
  const [loaded, setLoaded] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const challenge = PG_CHALLENGES.find((c) => c.id === tab);
  const onRun = useCallback(
    ({ explained }: { explained: Explained }) => {
      if (!challenge) return;
      if (challenge.passed(explained)) {
        setDone(challenge.done(explained));
        mark(challenge.id);
      } else setDone(null);
    },
    [challenge, mark],
  );
  return (
    <section aria-labelledby="pg-lab" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h2 id="pg-lab" className="t-h3">Indexes in Postgres</h2>
        <p className="t-ui mt-1 max-w-[70ch] text-muted">An index is a second copy of some columns, kept in an order that makes a lookup quick. Add one, take it away, and read what Postgres did: which plan it chose, how many rows it read and how many pages it touched.</p>
      </div>
      <Tabs label="Postgres lab" tabs={[{ id: FREE, title: "Free play" }, ...PG_CHALLENGES]} current={tab} solved={solved} onPick={(id) => { setTab(id); setDone(null); }} />
      {challenge && <Brief brief={challenge.brief} done={done} />}
      <PgLab
        key={tab}
        lab={challenge?.lab ?? FREE_PG}
        queries={challenge ? undefined : FREE_QUERIES}
        custom={!challenge}
        autoload={loaded}
        onLoaded={() => setLoaded(true)}
        onRun={onRun}
        title={challenge ? challenge.title : "Free play"}
      />
    </section>
  );
}

function LsmSection({ solved, mark }: { solved: string[]; mark: (id: string) => void }) {
  const [tab, setTab] = useState(FREE);
  const [done, setDone] = useState<string | null>(null);
  const challenge = LSM_CHALLENGES.find((c) => c.id === tab);
  const lab = challenge ?? LSM_FREE;
  const onRun = useCallback(
    (_: unknown, k: LsmCounters) => {
      if (!challenge) return;
      if (challenge.passed(k)) {
        setDone(challenge.done(k));
        mark(challenge.id);
      } else setDone(null);
    },
    [challenge, mark],
  );
  return (
    <section aria-labelledby="lsm-lab" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h2 id="lsm-lab" className="t-h3">Log-structured storage</h2>
        <p className="t-ui mt-1 max-w-[70ch] text-muted">An LSM-tree writes to memory, flushes sorted files to disk and merges them in the background. Run a seeded workload through a small, real engine and watch the files flush and merge, then count what it cost: bytes written, disk reads per get, and compaction still waiting.</p>
      </div>
      <Tabs label="LSM lab" tabs={[{ id: FREE, title: "Free play" }, ...LSM_CHALLENGES]} current={tab} solved={solved} onPick={(id) => { setTab(id); setDone(null); }} />
      {challenge && <Brief brief={challenge.brief} done={done} />}
      <LsmLab key={tab} workload={lab.workload} start={lab.start} controls={lab.controls} onRun={onRun} title={challenge ? challenge.title : "Free play"} />
    </section>
  );
}
