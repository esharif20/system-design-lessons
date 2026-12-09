import { describe, expect, it } from "vitest";
import { meResponse } from "./me";

describe("meResponse", () => {
  it("says signed out without a user", () => {
    expect(meResponse(null, "1")).toEqual({ signedIn: false, owner: false });
  });
  it("flags the owner and passes the login", () => {
    expect(meResponse({ id: "u", githubId: "1", login: "me" }, "1")).toEqual({ signedIn: true, owner: true, login: "me" });
    expect(meResponse({ id: "v", githubId: "2", login: "you" }, "1", 2)).toEqual({ signedIn: true, owner: false, login: "you", remainingToday: 2 });
    expect(meResponse({ id: "u", githubId: "1", login: "me" }, "1", 2)).not.toHaveProperty("remainingToday");
  });
});
