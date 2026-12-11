"use client";
// The Postgres lab panel: real Postgres (PGlite) in a Worker, one seeded table, a query, and indexes
// the learner switches on and off. It shows the plan Postgres chose as a tree, with rows read and
// pages touched. Those are counts, the same on every machine; the time is shown small and as what it
// is, WASM in memory.
import { useEffect, useId, useState } from "react";
import { parseIndex, TABLES, type PlanStep } from "@/src/labs/pg";
import { primary } from "@/src/ui/Button";
import { rowsGuessRight, rowsWords, type RowsGuess } from "@/src/labs/words";
import { Choice, Tile, usePrevious } from "./controls";
import { Jargon } from "./Jargon";
import { Question } from "./Question";
import { usePgRun, type PgRun } from "./usePgRun";

const nf = new Intl.NumberFormat("en-GB");
// What the browser fetches on first use, measured in the spike: brotli 3.9 MB, gzip 5.5 MB.
export const PG_DOWNLOAD = "about 4 MB";

export type PgLabSpec = { table: string; rows: number; query: string; indexes: string[] };
export type PgQuery = { label: string; sql: string };

// `autoload`: start Postgres on mount, for a learner who already pressed load on this page.
// `queryOf`: a lab problem's design may answer from a view, so the query follows the indexes chosen.
// `guided`: before Postgres loads, ask how many rows the query will read, with no index yet.
export function PgLab({ lab, queries, custom = false, autoload = false, queryOf, onRun, onLoaded, title = "Run it for real", onClose, guided = false }: { lab: PgLabSpec; queries?: PgQuery[]; custom?: boolean; autoload?: boolean; queryOf?: (indexes: string[]) => string; onRun?: (run: PgRun, query: string) => void; onLoaded?: () => void; title?: string; onClose?: () => void; guided?: boolean }) {
  const [guess, setGuess] = useState<RowsGuess>("some");
  const asked = guided;
  const { state, run, running, error, open, explain } = usePgRun();
  const [picked, setQuery] = useState(lab.query);
  // Sorted, so the right answer is not always in the same place.
  const [candidates, setCandidates] = useState<string[]>(() => [...lab.indexes].sort());
  const [on, setOn] = useState<string[]>([]);
  const [history, setHistory] = useState<{ label: string; run: PgRun }[]>([]);
  const table = TABLES[lab.table];
  const query = queryOf ? queryOf(on) : picked;
  const ready = state.status === "ready";
  const nums = run ? run.explained : null;
  const before = usePrevious(nums);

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
    <section aria-label="Postgres lab" data-lab="pg" className="@container min-w-0 rounded-[10px] border border-grid-major bg-paper">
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

      {guided && state.status === "idle" ? (
        <div className="grid max-w-[40rem] gap-3 p-4">
          <Question
            question={<>{nf.format(lab.rows)} rows of <span className="font-mono text-sm">{table?.label ?? lab.table}</span>, and no <Jargon term="index" gloss /> yet. To answer the query below, how many rows will Postgres read?</>}
            guess={<Choice label="Your guess" value={guess} onChange={setGuess} options={[{ value: "returned", label: "Only the rows it returns" }, { value: "some", label: "Some of the table" }, { value: "all", label: `Every row: all ${nf.format(lab.rows)}` }]} />}
            run={`Load Postgres and run (${PG_DOWNLOAD})`}
            onRun={() => open(lab.table, lab.rows)}
            note="Nothing downloads until you press it. A phone may take a few seconds."
          />
          <pre className="overflow-x-auto rounded-lg bg-ink p-3 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-paper">{query}</pre>
        </div>
      ) : state.status === "idle" || state.status === "loading" ? (
        <div className="grid gap-3 p-4">
          <p className="t-ui text-ink">
            {nf.format(lab.rows)} rows of <span className="font-mono text-sm">{table?.label ?? lab.table}</span>, built the same way on every machine.
          </p>
          <button type="button" disabled={state.status === "loading"} onClick={() => open(lab.table, lab.rows)} className={primary("md", "justify-self-start")}>
            {state.status === "loading" ? "Starting Postgres and building the table…" : `Load Postgres (${PG_DOWNLOAD} download)`}
          </button>
          <p className="t-caption">Nothing downloads until you press it. A phone may take a few seconds.</p>
        </div>
      ) : state.status === "dead" || state.status === "error" ? (
        <p role="alert" className="t-ui m-4 rounded-lg border border-bad/30 p-3 text-bad">{state.message}</p>
      ) : (
        <div className="grid gap-5 p-4 @3xl:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)]">
          <div data-lab-controls className="grid min-w-0 content-start gap-4">
            {queries && queries.length > 1 ? <Choice label="Query" value={picked} onChange={setQuery} options={queries.map((q) => ({ value: q.sql, label: q.label }))} /> : null}
            <pre className="overflow-x-auto rounded-lg bg-ink p-3 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap text-paper">{query}</pre>
            <fieldset className="grid gap-2">
              <legend className="t-label mb-1 text-ink">Indexes on {lab.table}</legend>
              {candidates.map((ddl) => {
                const built = on.includes(ddl);
                return (
                  <button key={ddl} type="button" aria-label={ddl} aria-pressed={built} onClick={() => toggle(ddl)} className={`grid min-h-11 grid-cols-[auto_1fr] items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors duration-150 motion-reduce:transition-none ${built ? "border-accent bg-accent/5" : "border-grid-major hover:border-ink"}`}>
                    <span aria-hidden className={`mt-0.5 grid h-5 w-9 items-center rounded-full p-0.5 transition-colors duration-150 ${built ? "bg-accent" : "bg-grid-major"}`}>
                      <span className={`size-4 rounded-full bg-paper transition-transform duration-150 motion-reduce:transition-none ${built ? "translate-x-4" : ""}`} />
                    </span>
                    <span className="min-w-0">
                      <span className="font-mono text-xs leading-relaxed break-words text-ink">{ddl}</span>
                      <span className="t-caption block">{built ? "Built" : "Not built"}</span>
                    </span>
                  </button>
                );
              })}
              {candidates.length === 0 && <p className="t-caption">No indexes yet: Postgres can only read the whole table.</p>}
              {custom && <AddIndex table={lab.table} onAdd={(ddl) => { setCandidates((c) => (c.includes(ddl) ? c : [...c, ddl])); setOn((xs) => [...xs, ddl]); }} />}
            </fieldset>
            {state.status === "ready" && <p className="t-caption">Postgres started and built the table in {secs(state.ms)}.</p>}
          </div>

          <div data-lab-stage className="grid min-w-0 content-start gap-4" aria-busy={running} aria-live="polite">
            {error && <p role="alert" className="t-ui text-bad">{error}</p>}
            {run && asked && <Answer run={run} rows={lab.rows} guess={history.length <= 1 ? guess : null} />}
            {run ? <Result run={run} history={history} rows={lab.rows} running={running} before={before} /> : <p className="t-ui text-muted">Running EXPLAIN…</p>}
          </div>
        </div>
      )}
    </section>
  );
}

// The answer in words first: rows read against rows returned, and the guess against it. After the
// first run the guess has done its job and the words follow each change instead.
function Answer({ run, rows, guess }: { run: PgRun; rows: number; guess: RowsGuess | null }) {
  const e = run.explained;
  const seq = scanOf(e.plan) === "Seq Scan";
  return (
    <div className="grid gap-1">
      <p className="t-body text-ink">{rowsWords(e.rowsRead, e.rowsReturned, rows)}</p>
      <p className="t-ui text-muted">
        {seq ? <>It chose a <Jargon term="Seq Scan" gloss />. Now build an index on the left and run it again.</> : <>It used {scanOf(e.plan) === "Index Only Scan" ? "the index alone" : "an index"}, touching {nf.format(e.pages)} <Jargon term="page">pages</Jargon>.</>}
        {guess && <> {rowsGuessRight(guess, e.rowsRead, e.rowsReturned, rows) ? "Your guess was right." : "Not what you guessed."}</>}
      </p>
    </div>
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

function Result({ run, history, rows, running, before }: { run: PgRun; history: { label: string; run: PgRun }[]; rows: number; running: boolean; before: PgRun["explained"] | null }) {
  const e = run.explained;
  const share = e.rowsRead / rows;
  const n = (v: number) => nf.format(v);
  return (
    <div className={`grid gap-4 transition-opacity duration-150 ${running ? "opacity-60" : ""}`}>
      <dl data-lab-tiles className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
        <Tile label="Rows read" hint="Rows Postgres looked at to answer." value={n(e.rowsRead)} now={e.rowsRead} before={before?.rowsRead} format={n} />
        <Tile label="Rows returned" hint="Rows the query asked for." value={n(e.rowsReturned)} now={e.rowsReturned} before={before?.rowsReturned} better="neither" format={n} />
        <Tile label="Pages touched" hint="8 kB pages read, from the table or an index." value={n(e.pages)} now={e.pages} before={before?.pages} format={n} />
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
            <tr><th className="font-medium">Indexes</th><th className="font-medium">Plan</th><th className="ps-3 text-right font-medium">Rows read</th><th className="ps-3 text-right font-medium">Pages</th></tr>
          </thead>
          <tbody className="font-mono text-ink">
            {history.map((h, i) => (
              <tr key={i} className="border-t border-grid-fine">
                <td className="py-1 pe-2 break-all">{h.label}</td>
                <td className="py-1 pe-2">{scanOf(h.run.explained.plan)}</td>
                <td className="py-1 ps-3 text-right tabular-nums">{nf.format(h.run.explained.rowsRead)}</td>
                <td className="py-1 ps-3 text-right tabular-nums">{nf.format(h.run.explained.pages)}</td>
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
const STRIPE = (node: string) => (node === "Seq Scan" ? "bg-gold" : node.includes("Index") ? "bg-accent" : "bg-grid-major");
// What each kind of step does, in plain words, for a learner who has not met the name before.
const SAYS = (node: string) =>
  node === "Seq Scan" ? "reads every row of the table" : node === "Index Only Scan" ? "answers from the index alone" : node === "Index Scan" ? "follows the index to each row" : node === "Bitmap Index Scan" ? "marks matching rows in the index" : node === "Bitmap Heap Scan" ? "visits the marked pages" : node === "Sort" ? "sorts the rows" : node === "Limit" ? "stops after enough rows" : node.includes("Aggregate") ? "adds rows up" : null;

function Step({ s, depth }: { s: PlanStep; depth: number }) {
  // Arrives with a short fade so a changed plan reads as changed; reduced motion skips it.
  const enter = (el: HTMLDivElement | null) => {
    if (!el || el.dataset.drawn === s.node || typeof el.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.drawn = s.node;
    el.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 220, delay: depth * 60, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
  };
  return (
    <li className="grid gap-1.5" style={{ marginInlineStart: depth ? "1.25rem" : 0 }}>
      <div ref={enter} className="relative rounded-lg border border-grid-major bg-paper py-2 ps-4 pe-3">
        <span aria-hidden className={`absolute inset-y-0 start-0 w-1 rounded-s-[7px] ${STRIPE(s.node)}`} />
        {depth > 0 && <span aria-hidden className="absolute -start-3 top-1/2 w-3 border-t border-grid-major" />}
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className={`rounded border px-1.5 py-0.5 text-xs font-semibold ${KIND(s.node)}`}>{s.node}</span>
          {s.on && <span className="font-mono text-xs text-ink">{s.on}</span>}
          {SAYS(s.node) && <span className="t-caption">{SAYS(s.node)}</span>}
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
