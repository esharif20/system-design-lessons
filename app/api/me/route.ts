import { getSessionUser } from "@/src/auth";
import { errorResponse } from "@/src/auth/errors";
import { meResponse } from "@/src/auth/me";
import { getDb } from "@/src/db";
import { remainingToday } from "@/src/review/sessions";

export async function GET(req: Request) {
  try {
    const user = await getSessionUser(req.headers);
    const left = user ? await remainingToday({ db: getDb() }, user.id) : undefined;
    return Response.json(meResponse(user, process.env.OWNER_GITHUB_ID, left));
  } catch (e) {
    return errorResponse(e);
  }
}
