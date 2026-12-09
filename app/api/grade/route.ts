import { google } from "@ai-sdk/google";
import { isOwner, requireUser } from "@/src/auth";
import { ApiFailure, errorResponse, parseBody } from "@/src/auth/errors";
import { MODELS } from "@/src/budget/budget.config";
import { resendMailer } from "@/src/budget/alerts";
import { GradeRequest } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { getDb } from "@/src/db";
import { gradeSession, type CodeGrade } from "@/src/review/graderService";

// TODO(GH-10): replace with `codeGrade` from src/review/codeGrade.ts once lane c lands it.
const codeGrade: CodeGrade = async () => {
  throw new ApiFailure("upstream_error", "Code grading is not available yet.");
};

export async function POST(req: Request) {
  try {
    const user = await requireUser(req.headers);
    const { sessionId } = await parseBody(req, GradeRequest);
    const db = getDb();
    const result = await gradeSession(
      { db, grader: { model: google(MODELS.grader), ledger: { db, mailer: resendMailer() } }, loadScenario, loadHidden, codeGrade },
      { userId: user.id, owner: isOwner(user) },
      sessionId,
    );
    return Response.json(result);
  } catch (e) {
    return errorResponse(e);
  }
}
