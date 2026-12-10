import Link from "next/link";
import { NAV_LINKS } from "./links";

export function Footer() {
  return (
    <footer className="mt-auto w-full border-t border-grid-major bg-paper">
      <div className="mx-auto flex w-full max-w-(--frame) flex-wrap items-baseline gap-x-8 gap-y-3 px-[clamp(16px,2.5vw,40px)] py-8 text-sm text-muted">
        <span className="wordmark text-ink">
          System design<span className="text-accent">.</span>
        </span>
        {NAV_LINKS.map((l) => (
          <Link key={l.label} href={l.href} className="transition-colors hover:text-ink">
            {l.label}
          </Link>
        ))}
        <Link href="/engineering" className="transition-colors hover:text-ink">
          How it&rsquo;s built
        </Link>
        <a
          href="https://github.com/esharif20/system-design-lessons"
          className="transition-colors hover:text-ink"
        >
          Source
        </a>
        <span className="ms-auto">
          Original explanations of ideas from the books, cited by chapter and section.
        </span>
      </div>
    </footer>
  );
}
