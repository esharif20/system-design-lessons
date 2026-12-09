import { submitRoute } from "@/src/review/routes";
import { serverCtx } from "@/src/review/server";

export const POST = (req: Request) => submitRoute(req, serverCtx());
