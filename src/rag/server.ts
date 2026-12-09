// The real Ask the book context for the route: the session user, the app's database for the ledger,
// the RAG database for the index, Claude Haiku and Gemini embeddings.
import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogle } from "@ai-sdk/google";
import { embed } from "ai";
import { getSessionUser } from "@/src/auth";
import { resendMailer } from "@/src/budget/alerts";
import { getDb } from "@/src/db";
import { ASK_MODEL, type AskCtx, type AskDeps } from "./ask";
import { ragDb } from "./db";
import { EMBED_MODEL, normalise, queryText } from "./embed";
import { EMBED_DIMS } from "./store";

let deps: Promise<AskDeps> | undefined;
async function build(): Promise<AskDeps> {
  const google = createGoogle({ apiKey: process.env.GEMINI_API_KEY });
  const embedder = google.embedding(EMBED_MODEL);
  return {
    db: getDb(),
    ragDb: await ragDb(),
    mailer: resendMailer(),
    model: createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY })(ASK_MODEL),
    embedQuery: async (q) => {
      const r = await embed({ model: embedder, value: queryText(q), providerOptions: { google: { outputDimensionality: EMBED_DIMS } }, maxRetries: 1 });
      return { vector: normalise(r.embedding), tokens: r.usage?.tokens };
    },
  };
}

export const serverAskCtx = (): AskCtx => ({
  getUser: getSessionUser,
  deps: () =>
    (deps ??= build().catch((e) => {
      deps = undefined;
      throw e;
    })),
});
