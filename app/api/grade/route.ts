import { gradeRoute } from "@/src/review/graderRoute";
import { serverCtx } from "@/src/review/server";

export const POST = (req: Request) => gradeRoute(req, serverCtx());
