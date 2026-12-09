import { clarifyRoute } from "@/src/review/routes";
import { serverCtx } from "@/src/review/server";

export const POST = (req: Request) => clarifyRoute(req, serverCtx());
