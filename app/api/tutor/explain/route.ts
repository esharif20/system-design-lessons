import { serverCtx } from "@/src/review/server";
import { tutorExplainRoute } from "@/src/tutor/routes";

export const POST = (req: Request) => tutorExplainRoute(req, serverCtx());
