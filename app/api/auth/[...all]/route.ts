import { getAuth } from "@/src/auth";

// Better Auth serves sign-in, the GitHub callback, sign-out and get-session under /api/auth/*.
export const GET = (req: Request) => getAuth().handler(req);
export const POST = (req: Request) => getAuth().handler(req);
