import { coverUrl } from "./covers";

// A book cover that reads as a physical book: rounded corners, a hairline edge, a soft layered shadow
// and a faint spine shade on the left. Nothing when we have no cover for the book.
export function CoverImage({ bookId, title, className = "", dim }: { bookId: string; title: string; className?: string; dim?: boolean }) {
  const src = coverUrl(bookId);
  if (!src) return null;
  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden rounded-[5px] ring-1 ring-black/10 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_8px_24px_-6px_rgba(15,23,42,0.22)] ${dim ? "opacity-60 grayscale" : ""} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a plain linked image; next/image would proxy it */}
      <img src={src} alt={`Cover of ${title}`} loading="lazy" className="h-full w-full object-cover" />
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/15 via-white/10 to-transparent" />
    </div>
  );
}
