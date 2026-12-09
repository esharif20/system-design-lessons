// POST /api/grade: wires the review deps into the grade service. Same shape as the other routes in
// routes.ts, so tests pass their own deps and user lookup.
import { GradeRequest } from "@/src/contracts";
import { parseBody } from "@/src/auth/errors";
import { codeGrade } from "./codeGrade";
import { gradeSession } from "./graderService";
import { run, signedIn, type RouteCtx } from "./routes";

export const gradeRoute = (req: Request, ctx: RouteCtx) =>
  run(async () => {
    const { user, owner } = await signedIn(req, ctx);
    const { sessionId } = await parseBody(req, GradeRequest);
    const d = ctx.deps;
    return gradeSession(
      {
        db: d.db,
        grader: { model: d.models.grader.model, ledger: d, rng: d.random },
        loadScenario: d.content.scenario,
        loadHidden: d.content.hidden,
        codeGrade: async ({ session, scenario, hidden }) => codeGrade(d.sim, scenario, hidden, session),
      },
      { userId: user.id, owner },
      sessionId,
    );
  });
