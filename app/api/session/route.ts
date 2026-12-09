import { sessionRoute } from "@/src/review/routes";
import { serverCtx } from "@/src/review/server";

export const POST = (req: Request) => sessionRoute(req, serverCtx());
