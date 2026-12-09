import { describe, expect, it } from "vitest";
import { getSessionUser, hasSessionCookie } from "./index";

describe("signed-out requests", () => {
  it("spots Better Auth's session cookie, with or without the __Secure- prefix", () => {
    expect(hasSessionCookie(new Headers({ cookie: "a=1; better-auth.session_token=x" }))).toBe(true);
    expect(hasSessionCookie(new Headers({ cookie: "__Secure-better-auth.session_token=x" }))).toBe(true);
    expect(hasSessionCookie(new Headers({ cookie: "other.session_token=x" }))).toBe(false);
    expect(hasSessionCookie(new Headers())).toBe(false);
  });
  it("returns null without touching the database when there is no session cookie", async () => {
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      await expect(getSessionUser(new Headers())).resolves.toBeNull();
    } finally {
      if (saved !== undefined) process.env.DATABASE_URL = saved;
    }
  });
});
