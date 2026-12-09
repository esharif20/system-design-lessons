// Entry point for the rag:* scripts: the real database, Claude Haiku and Gemini. With DATABASE_URL
// set it indexes Neon; without, the RAG PGlite database (src/rag/db.ts, RAG_PGLITE_DIR).
import { safeError } from "./errors";
import path from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { resendMailer, type Mailer } from "@/src/budget/alerts";
import { offlineMeter } from "@/src/budget/ledger";
import { main } from "./cli";
import { closeRagDb, ragDb } from "./db";
import { CONTEXT_MODEL } from "./context";
import { EMBED_MODEL, geminiBatchEmbedder, queryEmbedder } from "./embed";
import { citeMain } from "./cite/main";
import { evalMain } from "./eval/main";
import { serveStdio } from "./mcp";
import { readBookPdf } from "./pdf";
import { createRetriever } from "./store";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}


// Budget alerts go by email when Resend is configured, else to the terminal.
const mailer: Mailer = process.env.RESEND_API_KEY ? resendMailer() : { send: async ({ subject }) => console.log(`budget alert: ${subject}`) };

const retrieverFor = (db: Awaited<ReturnType<typeof ragDb>>) => {
  // Each query embedding is metered into one settled "search" row for this process (review F8).
  // A failed ledger write is healed by the next one, and never stops a search.
  const meter = offlineMeter({ db, mailer }, { userId: null, purpose: "search", model: "gemini-embedding-2-online" });
  const onTokens = (tokens: number) => void meter.add({ inputTokens: Number.isFinite(tokens) && tokens > 0 ? tokens : 30, outputTokens: 0 }).catch(() => {});
  // The query embedder is built on first use, so keyword mode runs without a Gemini key.
  return createRetriever(db, (q) => queryEmbedder(createGoogle({ apiKey: need("GEMINI_API_KEY") }).embedding(EMBED_MODEL), onTokens)(q));
};

async function run(): Promise<number> {
  const db = await ragDb();
  if (process.argv[2] === "eval" || process.argv[2] === "cite") {
    try {
      return await (process.argv[2] === "eval" ? evalMain : citeMain)(process.argv.slice(3), db);
    } finally {
      await closeRagDb();
    }
  }
  // rag:mcp: stdout is the protocol channel, so nothing else may print there.
  if (process.argv[2] === "mcp") {
    try {
      await serveStdio(retrieverFor(db));
      return 0;
    } finally {
      await closeRagDb();
    }
  }
  try {
    return await main(process.argv.slice(2), {
      db,
      print: (line) => console.log(line),
      ingestDeps: (pdfPath) => ({
        mailer,
        readBook: () => readBookPdf(path.resolve(pdfPath)),
        contextModel: createAnthropic({ apiKey: need("ANTHROPIC_API_KEY") })(CONTEXT_MODEL),
        embedDocs: geminiBatchEmbedder({ apiKey: need("GEMINI_API_KEY"), log: (l) => console.log(l) }),
      }),
      retriever: () => retrieverFor(db),
    });
  } finally {
    await closeRagDb();
  }
}

run().then(
  (code) => process.exit(code),
  (e) => {
    console.error(safeError(e));
    process.exit(1);
  },
);
