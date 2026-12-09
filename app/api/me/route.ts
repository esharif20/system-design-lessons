import { getSessionUser } from "@/src/auth";
import { errorResponse } from "@/src/auth/errors";
import { meResponse } from "@/src/auth/me";
import { getDb } from "@/src/db";
import { remainingToday } from "@/src/review/sessions";

export async function GET(req: Request) {
  // Read outside the try: during the build Next signals "this route is dynamic" by throwing here, and
  // that signal must not be caught and logged as an error.
  const headers = req.headers;
  try {
    const user = await getSessionUser(headers);
    const left = user ? await remainingToday({ db: getDb() }, user.id) : undefined;
    return Response.json(meResponse(user, process.env.OWNER_GITHUB_ID, left));
  } catch (e) {
    return errorResponse(e);
  }
}
