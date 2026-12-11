// GH-93 build mode: the design doc, pinned beside the board. Everything a build needs is here: the
// story, the use cases, every fact, the scale the run uses, the checks and the budget.
import { formatGbp } from "@/src/contracts";
import { LEVEL_LABEL, Markdown } from "@/src/scenario/BriefPanel";
import { TAG_LABEL, type BuildDoc, type DocFact } from "./doc";

function Facts({ facts }: { facts: DocFact[] }) {
  const groups = [...new Set(facts.map((f) => f.tag))];
  return (
    <div className="grid gap-4">
      {groups.map((tag) => (
        <div key={tag}>
          <h3 className="t-label text-muted">{TAG_LABEL[tag]}</h3>
          <ul className="mt-1 grid gap-1.5">
            {facts.filter((f) => f.tag === tag).map((f) => <li key={f.id} className="t-ui leading-relaxed">{f.text}</li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function DesignDoc({ doc }: { doc: BuildDoc }) {
  return (
    <article className="grid gap-6" aria-label="Design doc">
      <header>
        <p className="t-caption">{doc.product} · {LEVEL_LABEL[doc.level]} · design doc</p>
        <h1 className="t-h3 mt-1 text-balance">{doc.title}</h1>
      </header>
      <section aria-labelledby="doc-story">
        <h2 id="doc-story" className="sr-only">The story</h2>
        <div className="t-body"><Markdown md={doc.openerMd} /></div>
        {doc.contextMd && <div className="t-ui border-s-2 border-grid-major ps-3 text-muted"><Markdown md={doc.contextMd} /></div>}
      </section>
      <section aria-labelledby="doc-cases">
        <h2 id="doc-cases" className="t-title">Use cases</h2>
        <ol className="t-ui mt-2 grid list-decimal gap-1 ps-5">{doc.useCases.map((u) => <li key={u}>{u}</li>)}</ol>
      </section>
      <section aria-labelledby="doc-facts">
        <h2 id="doc-facts" className="t-title">Facts</h2>
        <p className="t-caption mt-0.5">Open book: in interview mode you would have to ask for these.</p>
        <div className="mt-3"><Facts facts={doc.facts} /></div>
      </section>
      <section aria-labelledby="doc-scale" className="rounded-lg bg-[#eef2f8] p-4">
        <h2 id="doc-scale" className="t-label">The run</h2>
        <div className="t-ui"><Markdown md={doc.scaleNoteMd} /></div>
      </section>
      <section aria-labelledby="doc-checks">
        <h2 id="doc-checks" className="t-title">Checks</h2>
        <p className="t-caption mt-0.5">Every run holds the board to all of these. Budget: <span className="num text-ink">{formatGbp(doc.budgetUsd)}</span> a month.</p>
        <div className="mt-3 grid gap-4">
          {doc.checks.map((c) => (
            <div key={c.caseId}>
              <h3 className="t-label">{c.caseLabel}</h3>
              <ul className="t-ui mt-1 grid gap-1">
                {c.checks.map((t) => <li key={t} className="flex gap-2"><span aria-hidden className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-faint" />{t}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>
      {doc.pairs.length > 0 && (
        <section aria-labelledby="doc-pairs">
          <h2 id="doc-pairs" className="t-title">Choices to weigh</h2>
          <ul className="t-ui mt-2 grid gap-1.5">{doc.pairs.map((p) => <li key={p.a}>{p.a} <span className="text-muted">against</span> {p.b}</li>)}</ul>
        </section>
      )}
      {doc.sources.length > 0 && (
        <section aria-labelledby="doc-sources">
          <h2 id="doc-sources" className="t-label text-muted">Further reading</h2>
          <ul className="t-caption mt-1 grid gap-1">{doc.sources.map((s) => <li key={s.url}><a href={s.url} className="text-accent underline-offset-4 hover:underline" rel="noreferrer" target="_blank">{s.label}</a></li>)}</ul>
          <p className="t-caption mt-1">Linked for the interview format only. Every number in this slice is ours.</p>
        </section>
      )}
    </article>
  );
}
