import { missedRoute } from "@/src/review/followUps";
import { serverCtx } from "@/src/review/server";

export const POST = (req: Request) => missedRoute(req, serverCtx());
