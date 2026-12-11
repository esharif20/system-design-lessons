// Who may see the named reference solutions. The scenario files are public on GitHub, so a signed-out
// visitor gets them without a session: the "press Submit first" gate is in the page. A call that names
// a session is checked on the server: it must be the caller's own and already submitted.
import { ApiFailure } from "@/src/auth/errors";
import type { ScenarioPublic } from "@/src/contracts";
import { publicReferences } from "@/src/content/public";

export type RevealDeps = {
  userId: string | null; // null = signed out
  scenario: (id: string) => ScenarioPublic;
  submittedSession: (userId: string, sessionId: string) => Promise<{ scenarioId: string }>;
};

export async function reveal(deps: RevealDeps, rawId: string, sessionId?: string) {
  const scenarioId = decodeURIComponent(rawId); // a variant id ("…@3") may arrive percent-encoded from the path
  const scenario = deps.scenario(scenarioId);
  if (sessionId) {
    if (!deps.userId) throw new ApiFailure("auth_required", "Sign in to use a saved session.");
    const s = await deps.submittedSession(deps.userId, sessionId);
    if (s.scenarioId !== scenarioId) throw new ApiFailure("not_found", "No such session.");
  }
  return { references: publicReferences(scenario.referenceSolutions) };
}
