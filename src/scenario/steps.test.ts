import { describe, expect, it } from "vitest";
import { canEnter, formatCountdown, nextStep, remainingMs, showsBoard } from "./steps";

describe("steps", () => {
  it("shows the board from Draw on", () => {
    expect(showsBoard("estimate")).toBe(false);
    expect(showsBoard("draw")).toBe(true);
    expect(showsBoard("review")).toBe(true);
  });
  it("keeps reveal and review closed until submit", () => {
    expect(canEnter("reveal", "reason", false)).toBe(false);
    expect(canEnter("reveal", "reason", true)).toBe(true);
    expect(canEnter("review", "reveal", false)).toBe(false);
  });
  it("allows going back and one step forward only", () => {
    expect(canEnter("brief", "run", false)).toBe(true);
    expect(canEnter("run", "brief", false)).toBe(false);
    expect(canEnter("clarify", "brief", false)).toBe(true);
  });
  it("stops at the last step", () => {
    expect(nextStep("review")).toBe("review");
    expect(nextStep("brief")).toBe("clarify");
  });
  it("formats the countdown", () => {
    expect(formatCountdown(30 * 60_000)).toBe("30:00");
    expect(formatCountdown(61_000)).toBe("1:01");
    expect(formatCountdown(-5)).toBe("0:00");
    expect(formatCountdown(3_725_000)).toBe("1:02:05");
    expect(remainingMs(1000, 30, 1000 + 60_000)).toBe(29 * 60_000);
  });
});
