import type { Book } from "@/src/contracts";

export const chapterSlug = (n: number) => `ch${String(n).padStart(2, "0")}`;

export type ChapterCard = {
  n: number;
  title: string;
  summary: string;
  live: boolean;
  href?: string;
  scenarios: number; // live scenarios in this chapter alone
};

const BOOK_AUTHORS: Record<string, string> = {
  "ddia-1e": "Martin Kleppmann",
};

// Original one-line chapter summaries for the book page (UK spelling).
const CHAPTER_SUMMARIES: Record<string, Record<number, string>> = {
  "ddia-1e": {
    1: "Load parameters, tail latency, and fan-out trade-offs, with two scenarios against the simulator.",
    2: "Relational, document, and graph models, and when each fits your access patterns.",
    3: "Log-structured merge-trees, B-trees, and column-oriented layouts for analytics.",
    4: "Rolling upgrades, schema compatibility, and how data travels across services.",
    5: "Leader-follower topologies, replication lag, and multi-leader conflict handling.",
    6: "Key-range and hash sharding, secondary indexes, and rebalancing under load.",
    7: "Isolation levels, write skew, and what serialisability actually costs.",
    8: "Partial failures, unreliable clocks, and network partitions.",
    9: "Linearisability, total order broadcast, and fault-tolerant consensus.",
    10: "Offline pipelines, distributed joins, and building derived datasets.",
    11: "Event logs, stream joins, and maintaining state over unbounded data.",
    12: "Unbundling databases, end-to-end correctness, and dataflow architecture.",
  },
};

export function bookAuthor(bookId: string): string {
  return BOOK_AUTHORS[bookId] ?? "";
}

// One entry per chapter in book.json. Only live chapters get a link: coming ones are not clickable.
export function chapterCards(book: Book, scenariosIn: (chapter: number) => number = () => 0): ChapterCard[] {
  const summaries = CHAPTER_SUMMARIES[book.id] ?? {};
  return book.chapters.map((c) => {
    const live = c.status === "live";
    return {
      n: c.n,
      title: c.title,
      summary: summaries[c.n] ?? "Interactive explainer and scenarios to follow.",
      live,
      scenarios: live ? scenariosIn(c.n) : 0,
      href: live ? `/books/${book.id}/${chapterSlug(c.n)}` : undefined,
    };
  });
}
