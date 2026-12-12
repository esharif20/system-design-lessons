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

// The scenario id the path names: a chapter's is numbered ("ch01" or "1"), a slice has its product there.
export const revealId = (book: string, chapter: string, scenario: string) => `${book}.${book === "slice" ? chapter : Number(chapter.replace(/^ch0*/, ""))}.${scenario}`;

export async function reveal(deps: RevealDeps, rawId: string, sessionId?: string) {
  // A variant id ("…@3") may arrive percent-encoded from the path. A bad escape, an unknown slug or a
  // seed the scenario does not have is the same thing to the caller: no such scenario.
  let scenarioId: string;
  let scenario: ScenarioPublic;
  try {
    scenarioId = decodeURIComponent(rawId);
    scenario = deps.scenario(scenarioId);
  } catch {
    throw new ApiFailure("not_found", "No such scenario.");
  }
  if (sessionId) {
    if (!deps.userId) throw new ApiFailure("auth_required", "Sign in to use a saved session.");
    const s = await deps.submittedSession(deps.userId, sessionId);
    if (s.scenarioId !== scenarioId) throw new ApiFailure("not_found", "No such session.");
  }
  return { references: publicReferences(scenario.referenceSolutions, scenario.reviewOnly) };
}
