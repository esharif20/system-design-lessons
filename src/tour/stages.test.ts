import { describe, expect, it, vi } from "vitest";
import type { SimResult } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { TOUR_SLICE } from "@/src/home/loop";
import { simulate } from "@/src/sim";
import { buildBudget, buildCases } from "@/src/slices/doc";
import type { El } from "@/src/whiteboard/outline";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { connect, disconnect, starter, tidy } from "./board";
import { place } from "./place";
import { tourRound } from "./round";
import { CACHE_LINK, factsOf, hasLink, LINKS, nextLink, say, strays, whyNot, type Link } from "./stages";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("@/src/content/hidden");
const s = tourRound(loadScenario(TOUR_SLICE), loadHidden(TOUR_SLICE)).pub;
const ref = s.referenceSolutions.at(-1)!.graph;
const cases = buildCases(s, buildBudget(s, "mid"));
const bare = (wide = true) => starter(ref, wide) as unknown as readonly El[];
const read = (els: readonly El[]) => canvasToGraph(els as never).graph;
const draw = (els: readonly El[], from: string, to: string) => connect(els, { from, to, why: "" } as Link);
const all = () => LINKS.reduce((els, l) => connect(els, l), bare());
const why = (els: readonly El[], l: Link) => whyNot(els as never, l);
const run = (els: readonly El[]): SimResult[] => cases.map((tc) => simulate(read(els), tc, { maxRequests: 5000 }));

describe("the guided board", () => {
  it("starts with the five parts and no arrows, and no two boxes overlap", () => {
    for (const wide of [true, false]) {
      const g = read(bare(wide));
      expect(g.nodes.map((n) => n.id)).toEqual(["client", "lb", "app", "cache", "db"]);
      expect(g.edges).toEqual([]);
      const rings = bare(wide).filter((e) => e.id.startsWith("ring_"));
      for (const a of rings) for (const b of rings) if (a !== b) expect(a.x! + a.width! + 40 <= b.x! || b.x! + b.width! + 40 <= a.x! || a.y! + a.height! + 40 <= b.y! || b.y! + b.height! + 40 <= a.y!, `${a.id} ${b.id}`).toBe(true);
    }
  });

  it("asks for the arrows in order, and Show me draws each one once", () => {
    let els = bare();
    LINKS.forEach((l, i) => {
      expect(nextLink(read(els))).toBe(i);
      els = connect(els, l);
      expect(hasLink(read(els), l)).toBe(true);
      expect(connect(els, l)).toBe(els);
    });
    expect(nextLink(read(els))).toBe(-1);
    // The reader sees cache-aside: the database is asked only on a miss.
    const g = read(els);
    expect(g.edges.find((e) => e.to === "db")!.missOf).toBe(g.edges.find((e) => e.to === "cache")!.id);
  });

  it("says why an arrow is not the one asked for", () => {
    const [first, , , last] = LINKS;
    expect(why(bare(), first)).toBeNull();
    expect(why(draw(bare(), "lb", "client"), first)).toMatch(/wrong way round/);
    expect(why(draw(bare(), "client", "app"), first)).toBe("I read that as Visitors → Link service. This one goes from Visitors to Load balancer.");
    const loose = connect(bare(), first).map((e) => (e.type === "arrow" ? { ...e, endBinding: null } : e));
    expect(nextLink(read(loose))).toBe(0);
    expect(why(loose, first)).toMatch(/not attached to a component at both ends/);
    expect(why(draw(bare(), "cache", "db"), last)).toMatch(/link service does the asking/);
    expect(why(connect(bare(), LINKS[1]), first)).toBeNull(); // drawn early, still one of the four
  });

  it("clears the tries that missed and keeps the rest", () => {
    const els = tidy(draw(connect(bare(), LINKS[0]), "lb", "client"));
    expect(strays(els as never)).toEqual([]);
    expect(read(els).edges).toHaveLength(1);
  });
});

describe("captions", () => {
  const base = factsOf(cases, run(all()))!;
  const broken = factsOf(cases, run(disconnect(all(), CACHE_LINK)))!;

  it("come from the run", () => {
    expect(base.met).toBe(base.total);
    expect(say("p99", base)!.text).toContain(say("p99", base)!.figure);
    expect(say("p99", { ...base, p99Ms: 31 })!).toMatchObject({ figure: "31 ms", text: expect.stringContaining("so it fails") });
    expect(say("boxes", base)!.text).toMatch(/calm.*only \d+ in every 100/);
    expect(say("checks", { ...base, met: 2 })!.figure).toBe(`2 of ${base.total}`);
  });

  it("show the database past its limit and p99 climbing once the cache arrow is gone", () => {
    expect(broken.dbBusy).toBeGreaterThan(1);
    expect(broken.p99Ms).toBeGreaterThan(base.p99Ms * 5);
    const t = say("broken", broken, base)!.text;
    expect(t).toContain(`${broken.dbBusy.toFixed(1)} times what it can serve`);
    expect(t).toContain(say("p99", base)!.figure);
    expect(t).toContain(say("p99", broken)!.figure);
  });
});

describe("the coach card", () => {
  it("takes the first side with room and stays on screen", () => {
    const [card, view] = [{ w: 350, h: 200 }, { w: 1440, h: 900 }];
    expect(place({ x: 600, y: 100, w: 200, h: 100 }, card, view).y).toBeGreaterThan(200);
    expect(place({ x: 600, y: 700, w: 200, h: 150 }, card, view).y).toBeLessThan(500);
    expect(place({ x: 0, y: 60, w: 400, h: 800 }, card, view).x).toBeGreaterThan(400);
    expect(place({ x: 20, y: 600, w: 600, h: 40 }, card, view, "right").x).toBeGreaterThan(620);
    const p = place({ x: 1400, y: 840, w: 30, h: 30 }, card, view);
    expect(p.x + card.w).toBeLessThanOrEqual(view.w);
  });
});
