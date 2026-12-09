import { askRoute } from "@/src/rag/ask";
import { serverAskCtx } from "@/src/rag/server";

export const POST = (req: Request) => askRoute(req, serverAskCtx());
