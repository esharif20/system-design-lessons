// `pnpm rag:eval [--book ddia-1e] [--file-search] [--yes] [--max-gbp 0.5] [--pdf books/<book>.pdf]`,
// or `pnpm rag:eval --gate` to calibrate Ask the book's weak-retrieval gate.
// Writes evals/REPORT.md (ids and numbers only) after a full run.
import { safeError } from "../errors";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createGoogle } from "@ai-sdk/google";
import { embed, embedMany } from "ai";
import { resendMailer, type Mailer } from "@/src/budget/alerts";
import type { Db } from "@/src/db";
import { EMBED_MODEL, geminiBatchEmbedder, normalise, queryText } from "../embed";
import { SCRATCH_DIR } from "../pdf";
import { EMBED_DIMS } from "../store";
import { MIN_COSINE } from "../ask";
import { fileSearchClient } from "./fileSearch";
import { gateReport, runGate } from "./gate";
import { renderReport } from "./report";
import { runEval, type Question } from "./run";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export async function evalMain(argv: string[], db: Db): Promise<number> {
  const flag = (name: string) => argv.includes(`--${name}`);
  const value = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  try {
    const book = value("book") ?? "ddia-1e";
    if (!/^[a-z0-9][a-z0-9-]*$/.test(book)) throw new Error("--book must be a book id");
    const maxGbp = Number(value("max-gbp") ?? 0.5);
    if (!Number.isFinite(maxGbp) || maxGbp < 0) throw new Error("--max-gbp must be a number");
    const set = JSON.parse(await readFile(path.join(process.cwd(), "evals/rag/questions.json"), "utf8")) as { book: string; questions: Question[] };
    if (set.book !== book) throw new Error(`evals/rag/questions.json is for ${set.book}, not ${book}`);
    const apiKey = need("GEMINI_API_KEY");
    const google = createGoogle({ apiKey });
    const cacheFile = path.join(SCRATCH_DIR, `eval-text-only-vectors-${book}.json`); // vectors only, outside the repo
    const mailer: Mailer = process.env.RESEND_API_KEY ? resendMailer() : { send: async ({ subject }) => console.log(`budget alert: ${subject}`) };
    const pdf = value("pdf") ?? `books/${book}.pdf`;
    const embedQuery = async (q: string) => {
      const e = await embed({ model: google.embedding(EMBED_MODEL), value: queryText(q), providerOptions: { google: { outputDimensionality: EMBED_DIMS } }, maxRetries: 1 });
      return { vector: normalise(e.embedding), tokens: e.usage?.tokens };
    };

    if (flag("gate")) {
      // About 70 query embeddings: well under 1p, so no estimate step.
      const off = JSON.parse(await readFile(path.join(process.cwd(), "evals/rag/off-topic.json"), "utf8")) as { questions: { id: string; question: string }[] };
      const g = await runGate({ db, mailer, print: (l) => console.log(l), embedQuery }, { book, inBook: set.questions, offTopic: off.questions });
      const reportFile = path.join(process.cwd(), "evals/REPORT.md");
      const report = await readFile(reportFile, "utf8").catch(() => "# Retrieval evals\n");
      const section = gateReport(g.result, MIN_COSINE, { inBook: set.questions.length, offTopic: off.questions.length });
      const i = report.indexOf("## Weak-retrieval gate");
      await writeFile(reportFile, (i >= 0 ? report.slice(0, i) : report.trimEnd() + "\n\n") + section);
      console.log("wrote the gate section of evals/REPORT.md");
      return 0;
    }

    const r = await runEval(
      {
        db,
        mailer,
        print: (l) => console.log(l),
        embedQuery,
        embedDocs: geminiBatchEmbedder({ apiKey, log: (l) => console.log(l) }),
        embedDocsOnline: async (texts) => {
          const r = await embedMany({ model: google.embedding(EMBED_MODEL), values: texts, providerOptions: { google: { outputDimensionality: EMBED_DIMS } }, maxRetries: 2 });
          return { vectors: r.embeddings.map((v) => normalise(v)), tokens: r.usage?.tokens };
        },
        vectorCache: {
          load: async () => {
            try {
              return new Map(Object.entries(JSON.parse(await readFile(cacheFile, "utf8")) as Record<string, { key: string; vector: number[] }>));
            } catch {
              return new Map();
            }
          },
          save: async (m) => {
            await mkdir(SCRATCH_DIR, { recursive: true });
            await writeFile(cacheFile, JSON.stringify(Object.fromEntries(m)));
          },
        },
        fileSearch: { client: fileSearchClient({ apiKey }), pdf: async () => new Uint8Array(await readFile(path.resolve(pdf))) },
      },
      { book, questions: set.questions, yes: flag("yes"), maxGbp, fileSearch: flag("file-search") },
    );
    if (r.status === "done") {
      const report = renderReport(r.scores, { book, date: new Date().toISOString().slice(0, 10), questions: set.questions });
      await writeFile(path.join(process.cwd(), "evals/REPORT.md"), report);
      console.log("wrote evals/REPORT.md");
    }
    return r.status === "refused" ? 1 : 0;
  } catch (e) {
    console.error(safeError(e));
    return 1;
  }
}
