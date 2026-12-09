// The real Better Auth GitHub sign-in, end to end on PGlite, with GitHub's HTTP API stubbed.
import { beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/src/db";
import { account } from "@/src/db/schema";
import { createTestDb, warmTestDb, WARM_MS } from "@/src/db/testing";
import { createAuth, getSessionUserWith, isOwner } from "./index";

// One warm PGlite boot under its own timeout (see WARM_MS in src/db/testing.ts).
beforeAll(warmTestDb, WARM_MS);

const BASE = "http://localhost:3000";
type Profile = { id: number; login: string; email: string };

function stubGitHub(profile: Profile) {
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://github.com/login/oauth/access_token")) {
      return Response.json({ access_token: "gho_test", token_type: "bearer", scope: "read:user,user:email" });
    }
    if (url === "https://api.github.com/user") {
      return Response.json({ id: profile.id, login: profile.login, name: null, email: profile.email, avatar_url: "" });
    }
    if (url === "https://api.github.com/user/emails") {
      return Response.json([{ email: profile.email, primary: true, verified: true, visibility: "public" }]);
    }
    return real(input, init);
  });
}

const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

async function signIn(auth: ReturnType<typeof createAuth>, profile: Profile): Promise<{ status: number; cookie: string }> {
  stubGitHub(profile);
  const start = await auth.handler(
    new Request(`${BASE}/api/auth/sign-in/social`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ provider: "github", callbackURL: "/" }) }),
  );
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state")!;
  const cb = await auth.handler(new Request(`${BASE}/api/auth/callback/github?code=abc&state=${state}`, { headers: { cookie: cookiesOf(start) } }));
  vi.unstubAllGlobals();
  return { status: cb.status, cookie: cookiesOf(cb) };
}

let db: Db;
let auth: ReturnType<typeof createAuth>;
beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_SECRET", "test-only-not-a-secret-0123456789abcdef");
  vi.stubEnv("BETTER_AUTH_URL", BASE);
  vi.stubEnv("GITHUB_CLIENT_ID", "test-client");
  vi.stubEnv("GITHUB_CLIENT_SECRET", "test-secret");
  db = (await createTestDb()).db;
  auth = createAuth(db);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GitHub sign-in", () => {
  it("makes the owner the owner after a real sign-up", async () => {
    const { cookie } = await signIn(auth, { id: 123, login: "me", email: "me@x.test" });
    const user = await getSessionUserWith(auth, db, new Headers({ cookie }));
    expect(user).toMatchObject({ githubId: "123", login: "me" });
    expect(isOwner(user, "123")).toBe(true);
    const accounts = await db.select().from(account);
    expect(accounts.map((a) => [a.providerId, a.accountId])).toEqual([["github", "123"]]); // GitHub's numeric id
  });

  it("gives someone else their own user, not the owner's", async () => {
    await signIn(auth, { id: 123, login: "me", email: "me@x.test" });
    const { cookie } = await signIn(auth, { id: 456, login: "you", email: "you@x.test" });
    const user = await getSessionUserWith(auth, db, new Headers({ cookie }));
    expect(user?.githubId).toBe("456");
    expect(isOwner(user, "123")).toBe(false);
  });

  it("does not link a different GitHub account that claims the owner's email", async () => {
    await signIn(auth, { id: 123, login: "me", email: "me@x.test" });
    const { cookie } = await signIn(auth, { id: 999, login: "intruder", email: "me@x.test" });
    const user = await getSessionUserWith(auth, db, new Headers({ cookie }));
    expect(isOwner(user, "123")).toBe(false);
  });

  it("does not let a user make themselves the owner through update-user", async () => {
    const { cookie } = await signIn(auth, { id: 456, login: "you", email: "you@x.test" });
    await auth.handler(
      new Request(`${BASE}/api/auth/update-user`, { method: "POST", headers: { cookie, origin: BASE, "content-type": "application/json" }, body: JSON.stringify({ githubId: "123", login: "me" }) }),
    );
    const user = await getSessionUserWith(auth, db, new Headers({ cookie }));
    expect(user?.githubId).toBe("456");
    expect(isOwner(user, "123")).toBe(false);
  });
});
