// Practice back to lesson. The link opens in a new tab: an attempt (clock, board, session) lives only
// in this page, and leaving it would lose it.
import type { Revisit } from "./links";

export function RevisitLink({ link }: { link: Revisit }) {
  return (
    <a href={link.href} target="_blank" rel="noopener" className="t-ui inline-flex min-h-11 items-center font-medium text-accent underline underline-offset-4 hover:text-accent-hover">
      <span>
        Revisit: {link.term}, step <span className="num">{link.n}</span>
        <span className="sr-only"> (opens in a new tab)</span>
      </span>
    </a>
  );
}

export function RevisitList({ links }: { links?: Revisit[] }) {
  if (!links?.length) return null;
  return (
    <nav aria-label="Concepts in the lesson" className="mt-5 border-t border-grid-major pt-3">
      <h2 className="t-label">Concepts this exercises</h2>
      <p className="t-caption">Each opens the lesson in a new tab.</p>
      <ul className="mt-1 flex flex-col items-start">
        {links.map((l) => <li key={l.term}><RevisitLink link={l} /></li>)}
      </ul>
    </nav>
  );
}
