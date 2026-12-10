"use client";

import { useState } from "react";
import { coverUrl } from "./covers";

// A book cover that reads as a physical book: rounded corners, a hairline edge, a soft layered shadow
// and a faint spine shade on the left. The title is set underneath, so a slow or failed cover service
// never leaves a blank rectangle. Nothing when we have no cover for the book.
export function CoverImage({ bookId, title, className = "", dim }: { bookId: string; title: string; className?: string; dim?: boolean }) {
  const src = coverUrl(bookId);
  const [failed, setFailed] = useState(false);
  if (!src) return null;
  return (
    <div
      className={`relative aspect-[2/3] overflow-hidden rounded-[5px] bg-paper ring-1 ring-black/10 shadow-[0_1px_2px_rgba(15,23,42,0.08),0_8px_24px_-6px_rgba(15,23,42,0.22)] ${dim ? "opacity-60 grayscale" : ""} ${className}`}
    >
      <span aria-hidden={!failed} className="absolute inset-0 flex items-center p-3 font-[family-name:var(--font-display)] text-lg leading-tight text-ink">
        {title}
      </span>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element -- a plain linked image; next/image would proxy it
        <img
          src={src}
          alt={`Cover of ${title}`}
          onError={() => setFailed(true)}
          // An image that failed before the page was interactive has already fired its error.
          ref={(img) => { if (img?.complete && img.naturalWidth === 0) setFailed(true); }}
          // Transparent text and no icon while loading, so the title underneath is what shows.
          className="relative h-full w-full object-cover text-transparent"
        />
      )}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/15 via-white/10 to-transparent" />
    </div>
  );
}
