import { describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import TodayPage from "./page";

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

describe("/today", () => {
  it("sends the visitor to Practice", () => {
    TodayPage();
    expect(redirect).toHaveBeenCalledWith("/practice");
  });
});
