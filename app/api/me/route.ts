import { getSessionUser } from "@/src/auth";
import { errorResponse } from "@/src/auth/errors";
import { meResponse } from "@/src/auth/me";

export async function GET(req: Request) {
  try {
    return Response.json(meResponse(await getSessionUser(req.headers)));
  } catch (e) {
    return errorResponse(e);
  }
}
