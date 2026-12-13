// The /labs entry for "Run for real" (GH-92). The other labs run one engine on its own; this one runs
// the learner's whole drawing, so it lives on a practice board, and the section links to boards where
// it shows something: a database past its capacity, a cache that can fail, a burst a queue must absorb.
import Link from "next/link";

export const DESIGN_PROBLEMS = [
  { id: "one-database-melts", title: "One database melts", shows: "Add a cache and see how many reads it really takes off the database at your size." },
  { id: "cache-goes-down", title: "The cache goes down", shows: "Kill the cache mid-run and watch every read fall through to the database." },
  { id: "burst-you-cannot-absorb", title: "A burst you cannot absorb", shows: "Put a queue in front, send ten times the traffic, and watch how far its real backlog grows." },
] as const;

export function DesignRunSection() {
  return (
    <section aria-labelledby="design-lab" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h2 id="design-lab" className="t-h3">Your design</h2>
        <p className="t-ui mt-1 max-w-[70ch] text-muted">
          On any practice board, press <span className="font-medium text-ink">Run for real</span> beside Run. Caches evict for real, queues keep a real log, rate limiters turn requests away, and every other box counts what reaches it. The replay plays on your own board, and a table puts the model&apos;s assumptions beside what the replay measured. Add a fault mid-run: kill a server, slow the database, or send ten times the traffic.
        </p>
      </div>
      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-3">
        {DESIGN_PROBLEMS.map((p) => (
          <li key={p.id}>
            <Link href={`/practice/${p.id}`} className="grid h-full content-start gap-1.5 rounded-[10px] border border-grid-major bg-paper p-4 transition-colors duration-150 hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none">
              <span className="t-title text-ink">{p.title}</span>
              <span className="t-ui text-muted">{p.shows}</span>
              <span className="t-caption mt-1 text-accent">Open the board</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="t-caption">
        It also sits on every capstone&apos;s Run step, and on <Link href="/practice" className="text-accent underline underline-offset-2">every practice problem</Link> you draw.
      </p>
    </section>
  );
}
