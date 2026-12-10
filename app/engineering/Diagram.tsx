// The architecture as three paths, in the site's graph-paper style. Plain HTML so the words stay
// selectable and the boxes stack on a phone.
type Node = { name: string; note: string; accent?: boolean };

const PATHS: { title: string; nodes: Node[] }[] = [
  {
    title: "A design session",
    nodes: [
      { name: "Whiteboard", note: "Excalidraw, turned into a typed graph" },
      { name: "Simulator", note: "Own engine, runs in a Web Worker" },
      { name: "API routes", note: "Sign-in, schemas, hidden answers stay here" },
      { name: "Budget ledger", note: "Reserve, call, settle", accent: true },
      { name: "Reviewer and grader", note: "Claude Haiku with tools; Gemini marks the rubric" },
    ],
  },
  {
    title: "Retrieval",
    nodes: [
      { name: "Book chunks", note: "Postgres with pgvector, private" },
      { name: "Keyword and vector", note: "Two searches per query" },
      { name: "Rank fusion", note: "Reciprocal rank fusion", accent: true },
      { name: "Who reads it", note: "Citation check, chapter writing, owner-only Q&A" },
    ],
  },
  {
    title: "Content",
    nodes: [
      { name: "A chapter I own", note: "Never enters the repository" },
      { name: "Original lesson", note: "Our words, cited by chapter and section" },
      { name: "Citation check", note: "Each claim judged against the index", accent: true },
      { name: "The site", note: "Next.js on Vercel" },
    ],
  },
];

export function Diagram() {
  return (
    <div className="paper-grid grid gap-6 rounded-[10px] border border-grid-major p-4 sm:p-6">
      {PATHS.map((p) => (
        <section key={p.title} aria-label={p.title}>
          <h3 className="t-label mb-2 text-ink">{p.title}</h3>
          <ol className="flex flex-col gap-6 lg:flex-row lg:gap-7">
            {p.nodes.map((n, i) => (
              <li
                key={n.name}
                className={`relative flex-1 rounded-lg border-[1.5px] bg-paper px-3 py-2.5 ${n.accent ? "border-accent" : "border-ink"}`}
              >
                <span className="t-ui block font-semibold">{n.name}</span>
                <span className="t-caption block">{n.note}</span>
                {i < p.nodes.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 top-full -translate-x-1/2 text-muted lg:left-full lg:top-1/2 lg:ml-3.5 lg:-translate-y-1/2"
                  >
                    <svg viewBox="0 0 16 16" className="size-4 rotate-90 lg:rotate-0" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path d="M2 8h11M9 4l4 4-4 4" />
                    </svg>
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
