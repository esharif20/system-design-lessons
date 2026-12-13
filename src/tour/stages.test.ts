import { describe, expect, it } from "vitest";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { TOUR_SLICE } from "@/src/home/loop";
import { simulate } from "@/src/sim/des";
import { boardToGraph } from "@/src/scenario/board";
import { buildBudget, buildCases } from "@/src/slices/doc";
import type { El } from "@/src/whiteboard/outline";
import { carry, connect, disconnect, starter, tidy } from "./board";
import { dock } from "./place";
import { readProgress } from "./progress";
import { boardIn, CACHE_LINK, casesIn, eventFirst, factsOf, hasLink, LINKS, linksIn, NAME, nextLink, partsIn, say, sayTrace, strays, whyNot, type Chapter, type Link } from "./stages";

const s = loadScenario(TOUR_SLICE);
const ref = s.referenceSolutions.at(-1)!.graph;
const full = buildCases(s, buildBudget(s, "mid"));
const bare = (wide = true) => starter(ref, wide) as unknown as readonly El[];
const read = (els: readonly El[]) => boardToGraph(els as never).graph;
// An arrow drawn by hand: it carries every request until `carry` says which are its own.
const draw = (els: readonly El[], from: string, to: string) => connect(els, { from, to, why: "" } as Link);
const all = (c: Chapter = 3, wide = true) => linksIn(c).reduce((els, l) => connect(els, l), bare(wide));
const why = (els: readonly El[], l: Link) => whyNot(els as never, l);
const CHAPTERS = [1, 2, 3] as const;
const run = (els: readonly El[], c: Chapter): SimResult[] => casesIn(full, c).map((tc) => simulate(boardIn(read(els), c), tc, { maxRequests: 5000 }));

describe("the guided board", () => {
  it.each([true, false])("starts with every box of the full design and no arrows, none overlapping (wide: %s)", (wide) => {
    const g = read(bare(wide));
    expect(g.nodes.map((n) => n.id).sort()).toEqual(Object.keys(NAME).sort());
    expect(g.nodes.map((n) => n.id).sort()).toEqual(ref.nodes.map((n) => n.id).sort());
    expect(g.edges).toEqual([]);
    const rings = bare(wide).filter((e) => e.id.startsWith("ring_"));
    for (const a of rings) for (const b of rings) if (a !== b) expect(a.x! + a.width! + 40 <= b.x! || b.x! + b.width! + 40 <= a.x! || a.y! + a.height! + 40 <= b.y! || b.y! + b.height! + 40 <= a.y!, `${a.id} ${b.id}`).toBe(true);
  });

  it.each([true, false])("has no arrow crossing a box or another arrow (wide: %s)", (wide) => {
    const rings = new Map(bare(wide).filter((e) => e.id.startsWith("ring_")).map((e) => [(e.customData?.sdmPart as { of: string }).of, { x: e.x!, y: e.y!, w: e.width!, h: e.height! }]));
    const mid = (id: string) => { const r = rings.get(id)!; return [r.x + r.w / 2, r.y + r.h / 2]; };
    const side = ([px, py]: number[], [qx, qy]: number[], [x, y]: number[]) => Math.sign((qx - px) * (y - py) - (qy - py) * (x - px));
    const cross = (p: number[], q: number[], a: number[], b: number[]) => side(p, q, a) * side(p, q, b) < 0 && side(a, b, p) * side(a, b, q) < 0;
    for (const l of LINKS) {
      const [p, q] = [mid(l.from), mid(l.to)];
      for (const [id, r] of rings) {
        if (id === l.from || id === l.to) continue;
        const c = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
        expect(c.some((k, i) => cross(p, q, k, c[(i + 1) % 4])), `${l.from}>${l.to} over ${id}`).toBe(false);
      }
      for (const m of LINKS) if (![m.from, m.to].some((x) => x === l.from || x === l.to)) expect(cross(p, q, mid(m.from), mid(m.to)), `${l.from}>${l.to} and ${m.from}>${m.to}`).toBe(false);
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
  });

  it("ends as the reference design, arrow for arrow, drawn by hand or shown", () => {
    const arrows = (g: DesignGraph) => g.edges.map((e) => ({ from: e.from, to: e.to, ops: e.ops, async: e.async, order: e.order, onMiss: !!e.missOf })).sort((a, b) => `${a.from}${a.to}`.localeCompare(`${b.from}${b.to}`));
    expect(arrows(read(all()))).toEqual(arrows(ref));
    const byHand = carry(LINKS.reduce((els, l) => draw(els, l.from, l.to), bare()));
    expect(arrows(read(byHand))).toEqual(arrows(ref));
    expect(carry(byHand)).toBe(byHand);
  });

  it("says why an arrow is not the one asked for", () => {
    const first = LINKS[0];
    const miss = LINKS[3];
    expect(why(bare(), first)).toBeNull();
    expect(why(draw(bare(), "lb", "client"), first)).toMatch(/wrong way round/);
    expect(why(draw(bare(), "client", "app"), first)).toBe("I read that as Visitors → Redirect service. This one goes from Visitors to Load balancer.");
    const loose = connect(bare(), first).map((e) => (e.type === "arrow" ? { ...e, endBinding: null } : e));
    expect(nextLink(read(loose))).toBe(0);
    expect(why(loose, first)).toMatch(/not attached to a component at both ends/);
    expect(why(draw(bare(), "cache", "db"), miss)).toMatch(/redirect service does the asking/);
    expect(why(connect(bare(), LINKS[8]), first)).toBeNull(); // drawn early, still one of the tour's
  });

  it("clears the tries that missed and keeps the rest", () => {
    const els = tidy(draw(connect(bare(), LINKS[0]), "lb", "client"));
    expect(strays(els as never)).toEqual([]);
    expect(read(els).edges).toHaveLength(1);
  });
});

describe("the three chapters", () => {
  it.each(CHAPTERS)("chapter %i holds every check on its own boxes and requests", (c) => {
    const g = boardIn(read(all(c)), c);
    expect(g.nodes.map((n) => n.id)).toEqual(expect.arrayContaining(partsIn(c)));
    expect(g.nodes).toHaveLength(partsIn(c).length);
    for (const r of run(all(c), c)) expect(r.invariants.filter((i) => !i.pass)).toEqual([]);
  });
  it("adds requests without changing the rate of those already there", () => {
    const rate = (c: Chapter, op: string) => { const { load } = casesIn(full, c)[0]; return load.rps * (load.operations.find((o) => o.name === op)?.share ?? 0); };
    for (const c of CHAPTERS) expect(rate(c, "redirect")).toBeCloseTo(36_000);
    expect([rate(1, "create"), rate(2, "create"), rate(3, "create")].map(Math.round)).toEqual([0, 400, 400]);
    expect(casesIn(full, 3)).toEqual(full);
  });
  it("charges only for the boxes reached so far", () => {
    const [one, two, three] = CHAPTERS.map((c) => run(all(c), c)[0].monthlyCostUsd);
    expect(one).toBeLessThan(two);
    expect(two).toBeLessThan(three);
  });
});

describe("captions", () => {
  const cases = casesIn(full, 3);
  const base = factsOf(cases, run(all(), 3))!;
  const broken = factsOf(cases, run(disconnect(all(), CACHE_LINK), 3))!;

  it("come from the run", () => {
    expect(base.met).toBe(base.total);
    expect(say("p99", base)!.text).toContain(say("p99", base)!.figure);
    expect(say("p99", { ...base, p99Ms: 31 })!).toMatchObject({ figure: "31 ms", text: expect.stringContaining("so it fails") });
    expect(say("boxes", base)!.text).toMatch(/calm.*only \d+ in every 100/);
    expect(say("checks", { ...base, met: 2 })!.figure).toBe(`2 of ${base.total}`);
    expect(say("checks", base)!.text).toContain("click store down for 20 seconds");
    expect(say("checks", factsOf(casesIn(full, 1), run(all(1), 1))!)!.text).not.toContain("click store");
    expect(say("made", base)!.text).toContain("the check allows 50 ms");
    expect(say("lag", base)!.text).toContain("2 seconds behind");
    expect(say("made", factsOf(casesIn(full, 1), run(all(1), 1))!)).toBeNull();
  });

  it("follow a click that hit the cache and one that had to ask the database", () => {
    const { trace } = simulate(boardIn(read(all(1)), 1), casesIn(full, 1)[0], { maxRequests: 5000, trace: true });
    const t = sayTrace(trace!)!;
    expect(t.text).toMatch(/Load balancer [\d.]+ ms, Redirect service [\d.]+ ms, Hot links [\d.]+ ms\. One of the slowest/);
    expect(t.text).toMatch(/Links [\d.]+ ms\. Its link was not in memory/);
    expect(sayTrace([])).toBeNull();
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

describe("the replay steps", () => {
  it("open on the case where something happens, and start again after a reload, which closes the dialog", () => {
    const cases = [{ id: "a", failures: [] }, { id: "b", failures: [{}] }] as unknown as TestCase[];
    expect(eventFirst(cases).map((c) => c.id)).toEqual(["b", "a"]);
    for (const stage of ["verdict", "replay", "event"]) expect(readProgress({ getItem: () => JSON.stringify({ stage }) } as never)?.stage).toBe("real");
  });
  it("puts the card clear of what it names inside the dialog", () => {
    const [view, card] = [{ w: 1440, h: 900 }, { w: 320, h: 240 }];
    const replay = { x: 168, y: 40, w: 1104, h: 420 };
    expect(dock(card, { x: 0, y: 0, ...view }, view, [replay]).y).toBeGreaterThan(460);
  });
});

describe("the coach card", () => {
  const card = { w: 320, h: 300 };
  const boards = { 1024: { x: 100, y: 61, w: 924, h: 774 }, 1280: { x: 100, y: 61, w: 1180, h: 774 }, 1440: { x: 100, y: 61, w: 1340, h: 774 }, 2048: { x: 100, y: 61, w: 1948, h: 1000 } };
  const inside = (p: { x: number; y: number }, view: { w: number; h: number }, c = card) => p.x >= 12 && p.y >= 12 && p.x + c.w <= view.w - 12 && p.y + c.h <= view.h - 12;
  it.each(Object.entries(boards))("has its place at the top right of the board at %s, clear of the tools and the list of paths", (w, board) => {
    const view = { w: Number(w), h: board.h + 126 };
    const avoid = [{ x: board.x + board.w / 2 - 163, y: 77, w: 326, h: 45 }, { x: board.x + 12, y: 141, w: 448, h: 86 }, { x: board.x + 16, y: 77, w: 36, h: 36 }];
    const p = dock(card, board, view, avoid);
    expect(inside(p, view)).toBe(true);
    expect(p.x + card.w).toBe(board.x + board.w - 16);
    for (const a of avoid) expect(p.x < a.x + a.w && a.x < p.x + card.w && p.y < a.y + a.h && a.y < p.y + card.h).toBe(false);
  });
  it("stays on the screen when the window is small, or the board is off it", () => {
    for (const view of [{ w: 700, h: 420 }, { w: 1024, h: 500 }]) for (const board of [boards[2048], { x: 0, y: 400, w: 200, h: 60 }]) expect(inside(dock(card, board, view), view)).toBe(true);
  });
});
