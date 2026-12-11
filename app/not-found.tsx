// The site's 404, in the same paper and type as every other page, with the ways back.
import Link from "next/link";
import { primary } from "@/src/ui/Button";

export default function NotFound() {
  return (
    <main className="paper-grid flex flex-1 items-center">
      <div className="mx-auto w-full max-w-(--frame) px-[clamp(16px,2.5vw,40px)] py-20">
        <p className="t-label text-muted">404</p>
        <h1 className="t-h1 mt-2 max-w-[20ch] text-balance">There is no page here</h1>
        <p className="t-ui mt-4 max-w-[34rem] text-muted">The link may be old, or the address mistyped. Pick up from one of these.</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/books" className={primary()}>Books</Link>
          <Link href="/practice" className="inline-flex min-h-11 items-center rounded-lg border border-grid-major bg-paper px-5 text-sm font-semibold text-ink transition-colors duration-150 hover:border-ink">Practice</Link>
          <Link href="/" className="inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium text-muted transition-colors duration-150 hover:text-ink">Home</Link>
        </div>
      </div>
    </main>
  );
}
