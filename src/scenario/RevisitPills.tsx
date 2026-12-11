// The concepts a scenario exercises, as quiet pills rather than a stack of underlined links (Neon
// whole-app review §7). Each opens the lesson step in a new tab, so the attempt here is never lost.
import type { Revisit } from "@/src/explainer/links";

export function RevisitPills({ links }: { links?: Revisit[] }) {
  if (!links?.length) return null;
  return (
    <nav aria-label="Concepts in the lesson" className="mt-5 border-t border-grid-major pt-3">
      <h2 className="t-label">Concepts this exercises <span className="font-normal text-muted">· open in a new tab</span></h2>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {links.map((l) => (
          <li key={l.term}>
            <a href={l.href} target="_blank" rel="noopener" aria-label={`Revisit: ${l.term}, step ${l.n} (opens in a new tab)`} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-grid-major bg-paper px-3 text-[13px] font-medium text-ink transition-colors duration-150 hover:border-accent hover:text-accent pointer-coarse:min-h-11">
              {l.term}
              <span className="text-muted">· step <span className="num">{l.n}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
