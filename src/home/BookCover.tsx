// Our own typographic cover: no publisher artwork. Square, ink on paper, one blue rule.
export function BookCover({ title, edition, author, dim }: { title: string; edition: string; author: string; dim?: boolean }) {
  return (
    <div
      className={`relative flex aspect-[3/4] w-full flex-col justify-between border border-ink p-5 ${dim ? "bg-locked-bg text-muted" : "bg-paper text-ink"}`}
      style={dim ? { background: "#f8fafc" } : undefined}
      aria-hidden="true"
    >
      <span className="num text-xs uppercase tracking-widest">{edition}</span>
      <div>
        <div className={`mb-3 h-1 w-10 ${dim ? "bg-faint" : "bg-accent"}`} />
        <p className="text-2xl font-bold leading-[1.05] tracking-[-0.03em]">{title}</p>
        <p className="mt-3 text-xs">{author}</p>
      </div>
    </div>
  );
}
