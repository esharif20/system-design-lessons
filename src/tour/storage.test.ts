import { describe, expect, it } from "vitest";
import { dismissTour, tourDismissed, TOUR_KEY } from "./storage";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("tour dismissal", () => {
  it("is remembered once dismissed", () => {
    const s = mem();
    expect(tourDismissed(s)).toBe(false);
    dismissTour(s);
    expect(s.getItem(TOUR_KEY)).toBe("done");
    expect(tourDismissed(s)).toBe(true);
  });
  it("copes with storage that throws or is missing", () => {
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    expect(tourDismissed(broken)).toBe(false);
    expect(() => dismissTour(broken)).not.toThrow();
    expect(tourDismissed(null)).toBe(false);
  });
});
