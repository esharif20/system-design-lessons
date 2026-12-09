// Our own typographic cover: no publisher artwork. Square, ink on paper, one blue rule.
export function BookCover({ title, edition, author, dim }: { title: string; edition: string; author: string; dim?: boolean }) {
  return (
    <div
      className={`relative flex aspect-[3/4] w-full flex-col justify-between border border-ink p-5 ${dim ? "bg-locked-bg text-muted" : "bg-paper text-ink"}`}
      style={dim ? { background: "#f8fafc" } : undefined}
      aria-hidden="true"
    >
      <span className="t-caption" style={{ color: "inherit" }}>{edition}</span>
      <div>
        <div className={`mb-3 h-1 w-10 ${dim ? "bg-faint" : "bg-accent"}`} />
        <p className="bk-cover-title font-[family-name:var(--font-display)] text-[1.75rem] leading-[1.04] tracking-[-0.02em]">{title}</p>
        <p className="mt-3 text-[0.8125rem]">{author}</p>
      </div>
    </div>
  );
}
