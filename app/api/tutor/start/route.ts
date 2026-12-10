import { serverCtx } from "@/src/review/server";
import { tutorStartRoute } from "@/src/tutor/routes";

export const POST = (req: Request) => tutorStartRoute(req, serverCtx());
