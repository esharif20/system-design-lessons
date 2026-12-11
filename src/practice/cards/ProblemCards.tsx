// The Practice index as cards: what each system looks like, what it is called and where you are
// with it. Up next carries the blue outline.
import Link from "next/link";
import { STATUS_LABEL, type Status } from "../filter";
import { Art } from "./art/Art";

const MARK: Record<Status, string> = { due: "text-accent", tried: "text-gold", solved: "text-good", new: "text-muted" };

function StatusMark({ status }: { status: Status }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${MARK[status]}`}>
      {status === "solved" && (
        <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4">
          <circle cx="8" cy="8" r="8" className="fill-good" />
          <path d="M4.5 8.2 7 10.6l4.5-5" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="stroke-paper" />
        </svg>
      )}
      {STATUS_LABEL[status]}
    </span>
  );
}

// `product` marks an interview slice: a long round, not a short problem, so its card says so.
export type Card = { id: string; title: string; status: Status; product?: string };

type Props<T extends Card> = {
  label?: string; // the list's accessible name
  rows: T[];
  numberOf: ReadonlyMap<string, number>; // the place in the whole list, so filtering keeps the numbers
  category: (row: T) => string | undefined;
  href: (id: string) => string;
  upNext: string | undefined;
};

export function ProblemCards<T extends Card>({ label = "Problem cards", rows, numberOf, category, href, upNext }: Props<T>) {
  return (
    <ol aria-label={label} className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] sm:gap-3">
      {rows.map((p) => (
        <li key={p.id} className="min-w-0">
          <Link
            href={href(p.id)}
            aria-current={p.id === upNext ? "step" : undefined}
            className={`flex h-full flex-col gap-2 rounded-[10px] transition-colors ${p.product ? "bg-[#eef2f8]" : "bg-paper"} ${p.id === upNext ? "border-2 border-accent p-[11px]" : "border border-grid-major p-3 hover:border-ink"}`}
          >
            <span className="t-caption flex items-start justify-between gap-2 leading-snug">
              <span className="num">{numberOf.get(p.id)}</span>
              <span className="text-right">{category(p)}</span>
            </span>
            <span className="grid gap-0.5">
              <span className="t-ui font-semibold leading-snug">{p.title}</span>
              {p.product && <span className="t-caption font-semibold leading-snug text-accent">Full round · Interview or Build</span>}
            </span>
            <span className="mt-auto py-1">
              <Art id={p.id} />
            </span>
            <span className="t-caption flex items-center justify-between gap-2 border-t border-grid-fine pt-2">
              <StatusMark status={p.status} />
              {p.id === upNext && <span className="font-semibold text-accent">Up next</span>}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
