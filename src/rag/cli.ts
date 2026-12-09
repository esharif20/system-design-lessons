// `pnpm rag:ingest <book> [--yes] [--context] [--max-gbp 3] [--pdf path]` and
// `pnpm rag:ask "<question>" [--book ddia-1e] [--chapter n] [--k 8] [--mode hybrid|keyword|vector]`.
// Both print to the terminal only and write nothing but the database (ADR 0008). bin.ts wires the
// real database and models; tests pass fakes.
import { pdfPages } from "./passage";
import { safeError } from "./errors";
import type { Db } from "@/src/db";
import { DEFAULT_MAX_GBP, runIngest, type IngestDeps } from "./ingest";
import type { RetrieveOpts, Retriever } from "./types";

export type CliEnv = {
  db: Db;
  print: (line: string) => void;
  ingestDeps: (pdfPath: string) => Omit<IngestDeps, "db" | "print">;
  retriever: () => Retriever;
};

export const ASK_PREVIEW_CHARS = 300;
const BOOK = /^[a-z0-9][a-z0-9-]*$/;
const MODES = new Set(["hybrid", "keyword", "vector"]);

// --name value pairs and bare flags; everything else is positional.
function parse(argv: string[]): { pos: string[]; flags: Map<string, string | true> } {
  const pos: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) pos.push(a);
    else if (a === "--yes" || a === "--context") flags.set(a.slice(2), true);
    else {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      flags.set(a.slice(2), v);
      i++;
    }
  }
  return { pos, flags };
}

const num = (v: string | true | undefined, name: string): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (typeof v !== "string" || !Number.isFinite(n) || n < 0) throw new Error(`--${name} must be a number`);
  return n;
};

// Returns the exit code.
export async function main(argv: string[], env: CliEnv): Promise<number> {
  const [command, ...rest] = argv;
  try {
    const { pos, flags } = parse(rest);
    if (command === "ingest") {
      const book = pos[0];
      if (!book || !BOOK.test(book)) throw new Error("usage: rag:ingest <book> [--yes] [--context] [--max-gbp 3] [--pdf books/<book>.pdf]");
      const pdf = typeof flags.get("pdf") === "string" ? (flags.get("pdf") as string) : `books/${book}.pdf`;
      const r = await runIngest(
        { ...env.ingestDeps(pdf), db: env.db, print: env.print },
        { book, yes: flags.get("yes") === true, context: flags.get("context") === true, maxGbp: num(flags.get("max-gbp"), "max-gbp") ?? DEFAULT_MAX_GBP },
      );
      return r.status === "indexed" || r.status === "estimated" ? 0 : 1;
    }
    if (command === "ask") {
      const query = pos.join(" ").trim();
      if (!query) throw new Error('usage: rag:ask "<question>" [--book ddia-1e] [--chapter n] [--k 8] [--mode hybrid|keyword|vector]');
      const mode = (flags.get("mode") ?? "hybrid") as string;
      if (!MODES.has(mode)) throw new Error("--mode must be hybrid, keyword or vector");
      const opts: RetrieveOpts = {
        book: typeof flags.get("book") === "string" ? (flags.get("book") as string) : "ddia-1e",
        chapter: num(flags.get("chapter"), "chapter"),
        k: num(flags.get("k"), "k"),
        mode: mode as RetrieveOpts["mode"],
      };
      const hits = await env.retriever().retrieve(query, opts);
      if (hits.length === 0) env.print("no hits");
      for (const h of hits) {
        const pages = pdfPages(h);
        const preview = h.text.replace(/\s+/g, " ").slice(0, ASK_PREVIEW_CHARS);
        env.print(`${h.rank}. ${h.id}  ch. ${h.chapter}, ${h.section}, ${pages} (PDF)  score ${h.score.toFixed(4)}\n   ${preview}`);
      }
      return 0;
    }
    throw new Error("usage: rag <ingest|ask> ...");
  } catch (e) {
    env.print(safeError(e));
    return 1;
  }
}
