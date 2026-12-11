"use client";
// The Postgres lab panel: real Postgres (PGlite) in a Worker, one seeded table, a query, and indexes
// the learner switches on and off. It shows the plan Postgres chose as a tree, with rows read and
// pages touched. Those are counts, the same on every machine; the time is shown small and as what it
// is, WASM in memory.
import { useEffect, useId, useState } from "react";
import { parseIndex, TABLES, type PlanStep } from "@/src/labs/pg";
import { usePgRun, type PgRun } from "./usePgRun";

const nf = new Intl.NumberFormat("en-GB");
// What the browser fetches on first use, measured in the spike: brotli 3.9 MB, gzip 5.5 MB.
export const PG_DOWNLOAD = "about 4 MB";

export type PgLabSpec = { table: string; rows: number; query: string; indexes: string[] };
export type PgQuery = { label: string; sql: string };

// `autoload`: start Postgres on mount, for a learner who already pressed load on this page.
// `queryOf`: a lab problem's design may answer from a view, so the query follows the indexes chosen.
export function PgLab({ lab, queries, custom = false, autoload = false, queryOf, onRun, onLoaded, title = "Run it for real", onClose }: { lab: PgLabSpec; queries?: PgQuery[]; custom?: boolean; autoload?: boolean; queryOf?: (indexes: string[]) => string; onRun?: (run: PgRun, query: string) => void; onLoaded?: () => void; title?: string; onClose?: () => void }) {
  const { state, run, running, error, open, explain } = usePgRun();
  const [picked, setQuery] = useState(lab.query);
  // Sorted, so the right answer is not always in the same place.
  const [candidates, setCandidates] = useState<string[]>(() => [...lab.indexes].sort());
  const [on, setOn] = useState<string[]>([]);
  const [history, setHistory] = useState<{ label: string; run: PgRun }[]>([]);
  const table = TABLES[lab.table];
  const query = queryOf ? queryOf(on) : picked;
  const ready = state.status === "ready";

  useEffect(() => {
    if (autoload) open(lab.table, lab.rows);
  }, [autoload, open, lab.table, lab.rows]);

  useEffect(() => {
    if (ready) onLoaded?.();
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps -- once when ready

  // Each change of index or query runs EXPLAIN again; building an index takes about a tenth of a second.
  useEffect(() => {
    if (ready) explain(lab.table, query, on);
  }, [ready, lab.table, query, on, explain]);

  useEffect(() => {
    if (!run) return;
    onRun?.(run, query);
    setHistory((h) => [{ label: run.indexes.length ? run.indexes.map(nameOf).join(" + ") : "no index", run }, ...h.filter((x) => x.run !== run)].slice(0, 4));
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new run

  const toggle = (ddl: string) => setOn((xs) => (xs.includes(ddl) ? xs.filter((x) => x !== ddl) : [...xs, ddl]));

  return (
    <section aria-label="Postgres lab" className="rounded-[10px] border border-grid-major bg-paper">
      <header className="flex items-start justify-between gap-3 border-b border-grid-major px-4 py-3">
        <div>
          <h3 className="t-title text-ink">{title}</h3>
          <p className="t-caption">Real Postgres (PGlite), on your machine, one connection, in memory; not a database server.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close the lab" className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:text-ink">
            <span aria-hidden className="text-2xl leading-none">×</span>
          </button>
        )}
      </header>

      {state.status === "idle" || state.status === "loading" ? (
        <div className="grid gap-3 p-4">
          <p className="t-ui text-ink">
            {nf.format(lab.rows)} rows of <span className="font-mono text-sm">{table?.label ?? lab.table}</span>, built the same way on every machine.
          </p>
          <button type="button" disabled={state.status === "loading"} onClick={() => open(lab.table, lab.rows)} className="min-h-11 justify-self-start rounded-lg bg-accent px-4 text-sm font-semibold text-paper transition-colors hover:bg-accent-hover disabled:bg-grid-major disabled:text-muted">
            {state.status === "loading" ? "Starting Postgres and building the table…" : `Load Postgres (${PG_DOWNLOAD} download)`}
          </button>
          <p className="t-caption">Nothing downloads until you press it. A phone may take a few seconds.</p>
        </div>
      ) : state.status === "dead" || state.status === "error" ? (
        <p role="alert" className="t-ui m-4 rounded-lg border border-bad/30 p-3 text-bad">{state.message}</p>
      ) : (
        <div className="grid gap-5 p-4 lg:grid-cols-[20rem_1fr]">
          <div className="grid content-start gap-4">
            {queries && queries.length > 1 ? (
              <label className="t-label grid gap-1.5 text-ink">
                Query
                <select value={picked} onChange={(e) => setQuery(e.target.value)} className="min-h-11 rounded-lg border border-grid-major bg-paper px-2 text-sm">
                  {queries.map((q) => <option key={q.sql} value={q.sql}>{q.label}</option>)}
                </select>
              </label>
            ) : null}
            <pre className="overflow-x-auto rounded-lg bg-ink p-3 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-paper">{query}</pre>
            <fieldset className="grid gap-2">
              <legend className="t-label mb-1 text-ink">Indexes on {lab.table}</legend>
              {candidates.map((ddl) => (
                <label key={ddl} className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${on.includes(ddl) ? "border-accent bg-accent/5" : "border-grid-major hover:border-ink"}`}>
                  <input type="checkbox" checked={on.includes(ddl)} onChange={() => toggle(ddl)} className="mt-1 accent-[var(--accent)]" />
                  <span className="min-w-0 font-mono text-xs leading-relaxed break-words text-ink">{ddl}</span>
                </label>
              ))}
              {candidates.length === 0 && <p className="t-caption">No indexes yet: Postgres can only read the whole table.</p>}
              {custom && <AddIndex table={lab.table} onAdd={(ddl) => { setCandidates((c) => (c.includes(ddl) ? c : [...c, ddl])); setOn((xs) => [...xs, ddl]); }} />}
            </fieldset>
            {state.status === "ready" && <p className="t-caption">Postgres started in {secs(state.loadMs)} and built the table in {secs(state.setupMs)}.</p>}
          </div>

          <div className="grid min-w-0 content-start gap-4" aria-busy={running} aria-live="polite">
            {error && <p role="alert" className="t-ui text-bad">{error}</p>}
            {run ? <Result run={run} history={history} rows={lab.rows} running={running} /> : <p className="t-ui text-muted">Running EXPLAIN…</p>}
          </div>
        </div>
      )}
    </section>
  );
}

const secs = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
export const nameOf = (ddl: string) => parseIndex(ddl)?.name ?? ddl;

function AddIndex({ table, onAdd }: { table: string; onAdd: (ddl: string) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const add = () => {
    const ok = parseIndex(text)?.table === table;
    setBad(!ok);
    if (ok) {
      onAdd(text.trim().replace(/;$/, ""));
      setText("");
    }
  };
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="t-caption">Or write your own</label>
      <div className="flex gap-2">
        <input id={id} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder={`CREATE INDEX my_idx ON ${table} (...)`} spellCheck={false} className="min-h-11 min-w-0 flex-1 rounded-lg border border-grid-major bg-paper px-2 font-mono text-xs" />
        <button type="button" onClick={add} className="min-h-11 rounded-lg border border-grid-major px-3 text-sm font-medium hover:border-ink">Add</button>
      </div>
      {bad && <p className="t-caption text-bad">One CREATE INDEX on {table}, please.</p>}
    </div>
  );
}

function Result({ run, history, rows, running }: { run: PgRun; history: { label: string; run: PgRun }[]; rows: number; running: boolean }) {
  const e = run.explained;
  const share = e.rowsRead / rows;
  return (
    <div className={`grid gap-4 transition-opacity duration-150 ${running ? "opacity-60" : ""}`}>
      <dl className="grid grid-cols-3 gap-3">
        <Stat label="Rows read" value={nf.format(e.rowsRead)} />
        <Stat label="Rows returned" value={nf.format(e.rowsReturned)} />
        <Stat label="8 kB pages touched" value={nf.format(e.pages)} />
      </dl>
      <div>
        <p className="t-caption mb-1">Share of the table read</p>
        <div className="h-2 overflow-hidden rounded-full bg-grid-fine">
          <div className="h-full rounded-full bg-accent transition-[width] duration-500 ease-[var(--ease-out)] motion-reduce:transition-none" style={{ width: `${Math.max(0.5, Math.min(100, share * 100))}%` }} />
        </div>
      </div>
      <figure className="m-0">
        <figcaption className="t-label mb-2 text-ink">The plan Postgres chose</figcaption>
        <ol className="grid gap-1.5">
          <Step s={e.plan} depth={0} />
        </ol>
      </figure>
      <p className="t-caption">EXPLAIN (ANALYZE, BUFFERS) took {e.ms.toFixed(2)} ms in WASM. Times this small are not worth comparing; rows and pages are.</p>
      {history.length > 1 && (
        <table className="t-caption w-full text-left">
          <caption className="t-label mb-1 text-left text-ink">Your last runs</caption>
          <thead>
            <tr><th className="font-medium">Indexes</th><th className="font-medium">Plan</th><th className="text-right font-medium">Rows read</th><th className="text-right font-medium">Pages</th></tr>
          </thead>
          <tbody className="font-mono text-ink">
            {history.map((h, i) => (
              <tr key={i} className="border-t border-grid-fine">
                <td className="py-1 pe-2 break-all">{h.label}</td>
                <td className="py-1 pe-2">{scanOf(h.run.explained.plan)}</td>
                <td className="py-1 text-right tabular-nums">{nf.format(h.run.explained.rowsRead)}</td>
                <td className="py-1 text-right tabular-nums">{nf.format(h.run.explained.pages)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// The deepest step: how rows came off the table (Seq Scan, Index Scan and so on).
export const scanOf = (s: PlanStep): string => (s.children.length ? scanOf(s.children[s.children.length - 1]) : s.node);

const KIND = (node: string) => (node === "Seq Scan" ? "border-gold text-gold" : node.includes("Index") ? "border-accent text-accent" : "border-grid-major text-ink");

function Step({ s, depth }: { s: PlanStep; depth: number }) {
  return (
    <li className="grid gap-1.5" style={{ marginInlineStart: depth ? "1.25rem" : 0 }}>
      <div className="relative rounded-lg border border-grid-major bg-paper px-3 py-2">
        {depth > 0 && <span aria-hidden className="absolute -start-3 top-1/2 w-3 border-t border-grid-major" />}
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className={`rounded border px-1.5 py-0.5 text-xs font-semibold ${KIND(s.node)}`}>{s.node}</span>
          {s.on && <span className="font-mono text-xs text-ink">{s.on}</span>}
        </p>
        {s.cond && <p className="mt-1 font-mono text-[0.75rem] break-words text-muted">{s.cond}</p>}
        <p className="t-caption mt-1 tabular-nums">
          {nf.format(s.rows)} rows out{s.removed ? `, ${nf.format(s.removed)} thrown away` : ""}
          {s.heapFetches !== undefined ? `, ${nf.format(s.heapFetches)} table visits` : ""}, {nf.format(s.pages)} pages
        </p>
      </div>
      {s.children.length > 0 && (
        <ol className="grid gap-1.5">
          {s.children.map((c, i) => <Step key={i} s={c} depth={depth + 1} />)}
        </ol>
      )}
    </li>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-grid-fine px-3 py-2">
      <dt className="t-caption">{label}</dt>
      <dd className="font-mono text-lg tabular-nums text-ink">{value}</dd>
    </div>
  );
}
