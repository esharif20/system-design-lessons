import type { MeResponse } from "@/src/contracts";
import { isOwner, type SessionUser } from "./index";

export function meResponse(user: SessionUser | null, ownerGithubId?: string): MeResponse {
  if (!user) return { signedIn: false, owner: false };
  return { signedIn: true, owner: isOwner(user, ownerGithubId), login: user.login ?? undefined };
}
