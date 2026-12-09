import { describe, expect, it } from "vitest";
import { analyse } from "@/src/sim";
import { HERO_ENTITIES, HERO_LINKS, heroView } from "./heroModel";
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
      expect(f.perSecond).toBe(RPS_RANGE.start);
    }
    expect(v.show).toEqual([...ids]);
  });
});
