import { describe, expect, it } from "vitest";
import { analyse } from "@/src/sim";
import { visualRate } from "@/src/scene/packets";
import { HERO_ENTITIES, HERO_LINKS, heroView, packetRate } from "./heroModel";
import { MINI_GRAPH, RPS_RANGE, miniCase } from "./miniSim";

describe("hero scene model numbers", () => {
  it("takes utilisation straight from analyse()", () => {
    for (const rps of [RPS_RANGE.min, RPS_RANGE.start, RPS_RANGE.max]) {
      const r = analyse(MINI_GRAPH, miniCase(rps));
      const util = Object.fromEntries(r.nodes.map((n) => [n.id, n.utilisation]));
      const v = heroView(rps);
      expect(v.util).toEqual({ lb: util.lb, app: util.app, db: util.db });
    }
  });
  it("flags the database only once it is over 100% busy", () => {
    expect(heroView(RPS_RANGE.start).flags).toEqual([]);
    expect(heroView(RPS_RANGE.max).flags).toEqual([{ at: "db", text: "Over capacity", level: "bad" }]);
  });
  it("runs every packet along a link between two drawn entities", () => {
    const ids = new Set(HERO_ENTITIES.map((e) => e.id));
    const v = heroView(RPS_RANGE.start);
    for (const f of v.flows) {
      const l = HERO_LINKS.find((x) => x.id === f.link)!;
      expect(ids.has(l.from) && ids.has(l.to)).toBe(true);
      expect(f.perSecond).toBe(packetRate(RPS_RANGE.start));
    }
    expect(v.show).toEqual([...ids]);
  });
  it("draws visibly more packets as the load goes up, and a queue at the database once it is over", () => {
    const rate = (rps: number) => visualRate(heroView(rps).flows.find((f) => f.link === "e1")!.perSecond);
    expect(rate(RPS_RANGE.min)).toBeCloseTo(1.5, 5);
    expect(rate(RPS_RANGE.max)).toBeCloseTo(8, 5);
    expect(rate(RPS_RANGE.start)).toBeGreaterThan(rate(RPS_RANGE.min) + 1);
    expect(heroView(RPS_RANGE.start).held).toEqual({});
    const hot = heroView(RPS_RANGE.max);
    expect(hot.held.db).toBeGreaterThan(0);
    const into = (v: typeof hot, id: string) => v.flows.find((f) => f.link === id)!.perSecond;
    expect(into(hot, "e3")).toBeLessThan(into(hot, "e2")); // the database serves less than arrives
  });
});
