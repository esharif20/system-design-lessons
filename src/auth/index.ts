// Sign-in with GitHub through Better Auth, the owner gate, and the session lookup routes use.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { and, eq } from "drizzle-orm";
import { dbReady, getDb, schema, type Db } from "@/src/db";
import { ApiFailure } from "./errors";

// githubId comes from the GitHub account row, never from a user-editable column.
export type SessionUser = { id: string; githubId?: string | null; login?: string | null };

export function createAuth(db: Db) {
  const clientId = process.env.GITHUB_CLIENT_ID ?? "";
  const clientSecret = process.env.GITHUB_CLIENT_SECRET ?? "";
  // Fail at start-up, not with an empty client_id on GitHub's sign-in page.
  if (process.env.NODE_ENV === "production" && (!clientId || !clientSecret)) {
    throw new Error("GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET must be set");
  }
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    user: {
      // Display only (see schema.ts). Better Auth drops input: false fields from the profile mapping,
      // so this one has to accept input, and so it must never decide anything.
      additionalFields: { login: { type: "string", required: false } },
    },
    account: {
      // One provider, so linking buys nothing. Left on, a GitHub account that verified the owner's
      // old email address would be linked to the owner's user.
      accountLinking: { enabled: false },
    },
    socialProviders: {
      github: { clientId, clientSecret, mapProfileToUser: (profile) => ({ login: profile.login }) },
    },
  });
}

// Built on first use so importing this module needs no secrets (tests, type checks).
type Auth = ReturnType<typeof createAuth>;
let auth: Auth | undefined;
export const getAuth = () => (auth ??= createAuth(getDb()));

export async function getSessionUserWith(a: Auth, db: Db, headers: Headers): Promise<SessionUser | null> {
  const s = await a.api.getSession({ headers });
  if (!s) return null;
  const [acc] = await db
    .select({ accountId: schema.account.accountId })
    .from(schema.account)
    .where(and(eq(schema.account.userId, s.user.id), eq(schema.account.providerId, "github")));
  return { id: s.user.id, githubId: acc?.accountId ?? null, login: (s.user as { login?: string | null }).login ?? null };
}

// Better Auth's cookie is "better-auth.session_token" ("__Secure-" prefixed over HTTPS). Without it
// there is no session, so a signed-out request never needs the database.
export const hasSessionCookie = (headers: Headers) =>
  /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(headers.get("cookie") ?? "");

// `next dev` only: every visitor is the owner, so the AI features work on localhost without a GitHub
// app. DEV_AUTO_SIGNIN=off in .env turns it off to try the signed-out path. NODE_ENV alone is not
// trusted: it is also off on Vercel (VERCEL or VERCEL_ENV set), and only a request to the loopback
// host (localhost, 127.0.0.1, [::1]) counts.
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
export function devAutoSignIn(env: Record<string, string | undefined>, host: string | null | undefined): boolean {
  return env.NODE_ENV === "development" && env.DEV_AUTO_SIGNIN !== "off" && !env.VERCEL && !env.VERCEL_ENV && LOOPBACK.test(host ?? "");
}

export const DEV_OWNER_ID = "dev-owner";

// The user row exists so sessions and ledger rows that point at it satisfy their foreign keys.
const devOwnerRows = new WeakMap<Db, Promise<unknown>>();
export async function devOwner(db: Db, ownerGithubId = process.env.OWNER_GITHUB_ID): Promise<SessionUser> {
  let row = devOwnerRows.get(db);
  if (!row) {
    row = db
      .insert(schema.user)
      .values({ id: DEV_OWNER_ID, name: "Dev owner", email: "dev-owner@localhost.invalid", login: "dev-owner" })
      .onConflictDoNothing()
      .execute();
    row.catch(() => devOwnerRows.delete(db));
    devOwnerRows.set(db, row);
  }
  await row;
  return { id: DEV_OWNER_ID, githubId: ownerGithubId || null, login: "dev-owner" };
}

export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  if (devAutoSignIn(process.env, headers.get("host"))) {
    await dbReady();
    return devOwner(getDb());
  }
  if (!hasSessionCookie(headers)) return null;
  // Every route asks who the user is before it queries, so in `next dev` this is where a request
  // waits for the local database to finish opening.
  await dbReady();
  return getSessionUserWith(getAuth(), getDb(), headers);
}

export async function requireUser(headers: Headers): Promise<SessionUser> {
  const user = await getSessionUser(headers);
  if (!user) throw new ApiFailure("auth_required", "Sign in with GitHub to use the AI features.");
  return user;
}

// True only for the owner's GitHub account. An unset or empty OWNER_GITHUB_ID means nobody is the
// owner. The comparison is exact: a stray space in the setting denies rather than guesses.
export function isOwner(user: SessionUser | null | undefined, ownerGithubId = process.env.OWNER_GITHUB_ID): boolean {
  return !!user?.githubId && !!ownerGithubId && user.githubId === ownerGithubId;
}
