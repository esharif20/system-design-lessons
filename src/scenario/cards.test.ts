import { describe, expect, it } from "vitest";
import { starterCards } from "./cards";

const domain = { entities: ["person", "place", "employer"].map((id) => ({ id, label: id, count: 10 })), relationships: [] };
const right = (w: number) => Math.max(...starterCards(domain, w).map((s) => (s.x as number) + ((s.width as number) ?? 0)));

describe("starterCards", () => {
  it("keeps every card inside a 390 px screen", () => {
    expect(right(390)).toBeLessThan(330);
    expect(new Set(starterCards(domain, 390).map((s) => s.id)).size).toBe(starterCards(domain, 390).length);
  });
  it("keeps the row on a wide screen", () => {
    expect(right(1440)).toBeGreaterThan(390);
  });
});
