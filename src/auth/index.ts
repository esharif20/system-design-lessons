// Sign-in with GitHub through Better Auth, the owner gate, and the session lookup routes use.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb, schema, type Db } from "@/src/db";
import { ApiFailure } from "./errors";

export type SessionUser = { id: string; githubId?: string | null; login?: string | null };

export function createAuth(db: Db) {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    user: {
      additionalFields: {
        githubId: { type: "string", required: false, input: false },
        login: { type: "string", required: false, input: false },
      },
    },
    socialProviders: {
      github: {
        clientId: process.env.GITHUB_CLIENT_ID ?? "",
        clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
        // GitHub's numeric id is stable; logins can be renamed and then taken by someone else.
        mapProfileToUser: (profile) => ({ githubId: String(profile.id), login: profile.login }),
      },
    },
  });
}

// Built on first use so importing this module needs no secrets (tests, type checks).
let auth: ReturnType<typeof createAuth> | undefined;
export const getAuth = () => (auth ??= createAuth(getDb()));

export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const s = await getAuth().api.getSession({ headers });
  return s ? (s.user as SessionUser) : null;
}

export async function requireUser(headers: Headers): Promise<SessionUser> {
  const user = await getSessionUser(headers);
  if (!user) throw new ApiFailure("auth_required", "Sign in with GitHub to use the AI features.");
  return user;
}

// True only for the owner's GitHub account. An unset OWNER_GITHUB_ID means nobody is the owner.
export function isOwner(user: SessionUser | null | undefined, ownerGithubId = process.env.OWNER_GITHUB_ID): boolean {
  return !!user?.githubId && !!ownerGithubId && user.githubId === ownerGithubId;
}
