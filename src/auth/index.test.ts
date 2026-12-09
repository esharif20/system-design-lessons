import { afterEach, describe, expect, it, vi } from "vitest";
import { isOwner } from "./index";

describe("isOwner", () => {
  it("is true only for the owner's GitHub id", () => {
    expect(isOwner({ id: "a", githubId: "123" }, "123")).toBe(true);
    expect(isOwner({ id: "b", githubId: "124" }, "123")).toBe(false);
    expect(isOwner({ id: "c", githubId: null, login: "123" }, "123")).toBe(false);
    expect(isOwner(null, "123")).toBe(false);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("makes nobody the owner when OWNER_GITHUB_ID is unset or empty", () => {
    vi.stubEnv("OWNER_GITHUB_ID", undefined);
    expect(isOwner({ id: "a", githubId: "123" })).toBe(false);
    vi.stubEnv("OWNER_GITHUB_ID", "");
    expect(isOwner({ id: "a", githubId: "123" })).toBe(false);
    expect(isOwner({ id: "a", githubId: "" })).toBe(false);
  });

  it("reads OWNER_GITHUB_ID from the environment and compares it exactly", () => {
    vi.stubEnv("OWNER_GITHUB_ID", "123");
    expect(isOwner({ id: "a", githubId: "123" })).toBe(true);
    vi.stubEnv("OWNER_GITHUB_ID", " 123"); // a stray space denies rather than guesses
    expect(isOwner({ id: "a", githubId: "123" })).toBe(false);
  });
});
