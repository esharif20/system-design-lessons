import { serverCtx } from "@/src/review/server";
import { labelsRoute } from "@/src/whiteboard/labels/routes";

export const POST = (req: Request) => labelsRoute(req, serverCtx());
