import { describe, expect, it } from "vitest";
import { isOwner } from "./index";

describe("isOwner", () => {
  it("is true only for the owner's GitHub id", () => {
    expect(isOwner({ id: "a", githubId: "123" }, "123")).toBe(true);
    expect(isOwner({ id: "b", githubId: "124" }, "123")).toBe(false);
    expect(isOwner({ id: "c", githubId: null, login: "123" }, "123")).toBe(false);
    expect(isOwner(null, "123")).toBe(false);
  });

  it("makes nobody the owner when OWNER_GITHUB_ID is unset", () => {
    expect(isOwner({ id: "a", githubId: "" }, "")).toBe(false);
    expect(isOwner({ id: "a", githubId: "123" }, undefined)).toBe(false);
  });
});
