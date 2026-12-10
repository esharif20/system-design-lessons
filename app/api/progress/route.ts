import { getSessionUser } from "@/src/auth";
import { getDb } from "@/src/db";
import { readProgressRoute, saveProgressRoute, type ProgressCtx } from "@/src/progress/routes";

const ctx: ProgressCtx = { db: getDb, getUser: getSessionUser };

export const GET = (req: Request) => readProgressRoute(req, ctx);
export const POST = (req: Request) => saveProgressRoute(req, ctx);
