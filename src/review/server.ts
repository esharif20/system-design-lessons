// The real context for route handlers.
import "server-only";
import { getSessionUser } from "@/src/auth";
import { serverDeps } from "./deps";
import type { RouteCtx } from "./routes";

export const serverCtx = (): RouteCtx => ({ deps: serverDeps(), getUser: getSessionUser });
