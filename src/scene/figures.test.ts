// The disk fleet and the time bars under the stage (GH-50): the picture agrees with the numbers.
import { describe, expect, it } from "vitest";
import { reliability, reliabilityMetrics } from "@/content/ddia-1e/ch01/scenes/reliability";
import { deadDisks } from "./primitives/fleet";

describe("disk fleet", () => {
  it("draws 10,000 disks, and each day kills a different one", () => {
    expect(reliabilityMetrics.disks).toBe(100 * 100);
    expect(reliability.entities.find((e) => e.id === "fleet")?.variant).toBe("fleet");
    expect(new Set(deadDisks.map(String)).size).toBe(deadDisks.length);
    expect(deadDisks.every(([i, j]) => i >= 0 && i < 100 && j >= 0 && j < 100)).toBe(true);
  });
});
