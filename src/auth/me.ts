import type { MeResponse } from "@/src/contracts";
import { isOwner, type SessionUser } from "./index";

// remainingToday is left out for the owner, who has no daily limit.
export function meResponse(user: SessionUser | null, ownerGithubId?: string, remainingToday?: number): MeResponse {
  if (!user) return { signedIn: false, owner: false };
  const owner = isOwner(user, ownerGithubId);
  return { signedIn: true, owner, login: user.login ?? undefined, ...(owner || remainingToday === undefined ? {} : { remainingToday }) };
}
