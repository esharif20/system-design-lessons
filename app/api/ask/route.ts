import { askEnabled, notFoundResponse } from "@/src/rag/enabled";

// Off in production before anything else runs: no sign-in check, no retriever, no model (GH-39,
// ADR 0008 amendment). The literal NODE_ENV test is one the bundler evaluates, so a production build
// drops the dynamic imports below, and with them the RAG PGlite code in src/rag/db.ts.
export const POST = async (req: Request) => {
  if (process.env.NODE_ENV === "production" || !askEnabled(process.env)) return notFoundResponse();
  const [{ askRoute }, { serverAskCtx }] = await Promise.all([import("@/src/rag/ask"), import("@/src/rag/server")]);
  return askRoute(req, serverAskCtx());
};
