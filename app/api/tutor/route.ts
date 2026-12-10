import { serverCtx } from "@/src/review/server";
import { tutorHintRoute } from "@/src/tutor/routes";

export const POST = (req: Request) => tutorHintRoute(req, serverCtx());
