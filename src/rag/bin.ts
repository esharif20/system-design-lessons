// Entry point for the rag:* scripts: the real database, Claude Haiku and Gemini. With DATABASE_URL
// set it indexes Neon; without, the local PGlite database in .pglite/ that `next dev` uses.
import path from "node:path";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { resendMailer, type Mailer } from "@/src/budget/alerts";
import { getDb, type Db } from "@/src/db";
import { main } from "./cli";
import { CONTEXT_MODEL } from "./context";
import { EMBED_MODEL, geminiBatchEmbedder, queryEmbedder } from "./embed";
import { readBookPdf } from "./pdf";
import { createRetriever } from "./store";

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function openDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  if (process.env.DATABASE_URL) return { db: getDb(), close: async () => {} };
  const { openLocalDb } = await import("@/src/db/local");
  const local = await openLocalDb(path.join(process.cwd(), ".pglite"));
  return { db: local.db, close: () => local.client.close() };
}

// Budget alerts go by email when Resend is configured, else to the terminal.
const mailer: Mailer = process.env.RESEND_API_KEY ? resendMailer() : { send: async ({ subject }) => console.log(`budget alert: ${subject}`) };

async function run(): Promise<number> {
  const { db, close } = await openDb();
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
      // The query embedder is built on first use, so keyword mode runs without a Gemini key.
      retriever: () => createRetriever(db, (q) => queryEmbedder(createGoogle({ apiKey: need("GEMINI_API_KEY") }).embedding(EMBED_MODEL))(q)),
    });
  } finally {
    await close();
  }
}

run().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
