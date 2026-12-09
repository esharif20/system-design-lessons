import { coverUrl } from "@/src/ui/covers";
import { CoverImage } from "@/src/ui/CoverImage";

// The book's real cover (linked from Open Library) when we know its ISBN; otherwise our own typographic
// plate: ink on paper, one blue rule.
export function BookCover({ id, title, edition, author, dim }: { id?: string; title: string; edition: string; author: string; dim?: boolean }) {
  const src = id ? coverUrl(id) : undefined;
  if (src) return <CoverImage bookId={id!} title={title} dim={dim} className="w-full" />;
  return (
    <div
      className={`bk-plate relative flex aspect-[3/4] w-full flex-col justify-between border border-ink ${dim ? "bg-locked-bg text-muted" : "bg-paper text-ink"}`}
      style={dim ? { background: "#f8fafc" } : undefined}
      aria-hidden="true"
    >
      <span className="t-caption" style={{ color: "inherit" }}>{edition}</span>
      <div>
        <div className={`mb-3 h-1 w-10 ${dim ? "bg-faint" : "bg-accent"}`} />
        <p className="bk-cover-title font-[family-name:var(--font-display)] leading-[1.04] tracking-[-0.02em]">{title}</p>
        <p className="mt-3 text-[0.8125rem]">{author}</p>
      </div>
    </div>
  );
}
