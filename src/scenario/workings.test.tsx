// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestCase } from "@/src/contracts";
import { DesignGraph, GraphNode } from "@/src/contracts/graph";
import { NodePanel } from "@/src/practice/workspace/NodePanel";
import { allProfiles, monteCarlo, simulate } from "@/src/sim";
import { load, readThrough } from "@/src/sim/__fixtures__/graphs";
import { factsFor, groupsOf, parseSource } from "@/src/workings/facts";
import { dwell, progress } from "@/src/workings/playback";
import { runOf, traceRun } from "@/src/workings/traceRun";
import { Workings } from "@/src/workings/Workings";
import { NodeInspector } from "./Inspector";

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);
const box = (type: string, profile: string, params = {}) => GraphNode.parse({ id: "n", type, profile, params });

describe("the profile card", () => {
  it("shows what a run assumes for a Redis cache, with its source link", () => {
    render(<NodeInspector node={box("cache", "redis", { instances: 3 })} onProfile={vi.fn()} onParam={vi.fn()} onDrill={vi.fn()} />);
    const card = screen.getByRole("region", { name: "What the run assumes for Redis" });
    expect(card.textContent).toContain("Read: 0.01 ms typical, 0.005–0.05 ms");
    expect(card.textContent).toContain("3 instances × 1 at a time = 3 work slots");
    expect(card.textContent).toContain("£610.85"); // 3 primaries and 3 replicas × $0.182 × 730 hours at 1.305
    const link = within(card).getAllByRole("link", { name: /^Redis documentation/ })[0];
    expect(link.getAttribute("href")).toBe("https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/benchmarks/");
    expect(card.textContent).toContain("70k to 140k GET/s on one connection");
  });

  it("is in the practice workspace's panel too, and leaves the client out", () => {
    const { rerender } = render(<NodePanel node={box("database", "postgres", { replicas: 2 })} label="Orders" onProfile={vi.fn()} onParam={vi.fn()} />);
    expect(screen.getByRole("region", { name: "What the run assumes for Postgres" }).textContent).toContain("2 copies × 8 at a time = 16 work slots");
    rerender(<NodePanel node={box("client", "browser")} label="Client" onProfile={vi.fn()} onParam={vi.fn()} />);
    expect(screen.queryByRole("region", { name: /What the run assumes/ })).toBeNull();
  });

  it("prices writes as the run does where they cost more than reads", () => {
    for (const [profile, read, write] of [["s3", "32p", "£4.06"], ["gcs", "31p", "£3.83"]]) {
      render(<NodeInspector node={box("object_store", profile)} onProfile={vi.fn()} onParam={vi.fn()} onDrill={vi.fn()} />);
      expect(screen.getByRole("region", { name: /What the run assumes/ }).textContent).toContain(`${read} per million reads, ${write} per million writes`);
      cleanup();
    }
  });

  it("claims no source for a service time set on the box, and shows the sourced one beside it", () => {
    const f = factsFor(box("app_server", "node", { serviceMs: 7 }))!;
    expect(f.read).toMatchObject({ typical: 7, low: 7, high: 7 });
    expect(f.read.source.href).toBeUndefined();
    expect(f.usual).toMatchObject({ typical: 5, low: 1, high: 20, source: { site: "TechEmpower benchmarks" } });
  });

  it("parses every catalogue source", () => {
    for (const p of allProfiles()) for (const s of [p.readMs.source, p.writeMs.source, p.defaults.source, p.usdPerInstanceMonth.source]) {
      const parsed = parseSource(s);
      if (s.startsWith("http")) expect(parsed.site).toBeTruthy();
      else expect(parsed.text).toBe(s);
    }
  });
});

describe("machines", () => {
  it("fill with use, stand for several slots in a big pool, and queue past 100%", () => {
    const at = (node: GraphNode, utilisation: number) => groupsOf(DesignGraph.parse({ version: 1, nodes: [node], edges: [] }), load(1, 10, 0), { id: "n", utilisation, throughputRps: 1 });
    const db = box("database", "postgres"); // 8 slots
    expect(at(db, 0.5)).toMatchObject([{ slots: 8, each: 1, shown: 8, busy: 4, waiting: 0 }]);
    expect(at(db, 1.5)).toMatchObject([{ busy: 8, waiting: 4 }]);
    expect(at(db, 40)[0].waiting).toBe(8);
    expect(at(box("cdn", "cloudfront"), 0)).toMatchObject([{ slots: 10000, each: 625, shown: 16 }]);
    // A queue that is full because its consumers are.
    expect(at(box("queue", "sqs", { consumers: 4 }), 0.9)).toMatchObject([{ slots: 4, kind: "consumer" }]);
    expect(at(box("client", "browser"), 0)).toEqual([]);
  });
});

describe("a worker pool with more boxes than its queue has partitions", () => {
  it("shows the boxes that work apart from the idle ones", () => {
    const graph = DesignGraph.parse({
      version: 1,
      nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "q", type: "queue", profile: "kafka", params: { partitions: 3 } }, { id: "w", type: "worker", profile: "generic", params: { instances: 4, concurrency: 2 } }],
      edges: [{ id: "a", from: "c", to: "q" }, { id: "b", from: "q", to: "w" }],
    });
    expect(groupsOf(graph, load(1, 10, 0), { id: "w", utilisation: 0.5, throughputRps: 1 })).toMatchObject([{ name: "3 working", u: 0.5, slots: 6 }, { name: "1 idle", u: 0, slots: 2 }]);
  });
});

describe("a replicated database", () => {
  const graph = DesignGraph.parse({
    version: 1,
    nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "db", type: "database", profile: "postgres", params: { replicas: 3 } }],
    edges: [{ id: "e", from: "c", to: "db", protocol: "inproc" }],
  });
  const tcOf = (kind: "read" | "write") => TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps: 3600, durationS: 10, operations: [{ name: "op", share: 1, kind }] } });
  const fills = (kind: "read" | "write") => {
    const tc = tcOf(kind);
    const { container } = render(<Workings graph={graph} testCase={tc} result={simulate(graph, tc)} maxRequests={5000} labelOf={(id) => id} />);
    return [...container.querySelectorAll("[data-group]")].map((g) => ({ name: g.textContent, full: [...g.querySelectorAll<HTMLElement>("[data-slot] > span")].reduce((s, e) => s + Number(/scaleY\((.*)\)/.exec(e.style.transform)![1]), 0) }));
  };

  it("fills the leader's slots alone under writes", () => {
    const [leader, followers] = fills("write");
    expect(leader.name).toMatch(/^1 leader, \d+% busy: 8 slots/);
    expect(leader.full).toBeGreaterThan(6);
    expect(followers.name).toMatch(/^2 followers, 0% busy: 16 slots/);
    expect(followers.full).toBe(0);
  });

  it("shares reads over every copy", () => {
    const [leader, followers] = fills("read");
    expect(leader.full).toBeGreaterThan(0);
    expect(followers.full).toBeCloseTo(leader.full * 2, 5);
  });
});

describe("the traced run", () => {
  const graph = readThrough(0.9);
  const tc = load(80, 100, 10);
  it("is the run on screen: same seed, same request cap, so its p99 is the one shown", () => {
    const shown = simulate(graph, tc, { seed: 7, maxRequests: 3000 });
    expect(traceRun({ graph, testCase: tc, maxRequests: 3000, ...runOf(shown) })).toEqual({ trace: simulate(graph, tc, { seed: 7, maxRequests: 3000, trace: true }).trace });
  });
  it("is the run nearest the median when the results come from many", () => {
    const shown = monteCarlo(graph, tc, { runs: 9, maxRequests: 2000 });
    const r = traceRun({ graph, testCase: tc, maxRequests: 2000, ...runOf(shown) });
    if ("error" in r) throw new Error(r.error);
    expect(Math.abs(r.trace[2].totalMs / shown.ops.read.p99Ms - 1)).toBeLessThan(0.1);
  });
});

describe("under the results", () => {
  const graph = readThrough(0.9);
  const tc = load(80, 100, 10);
  const label = (id: string) => ({ app: "App server", cache: "Cache", db: "Database" })[id] ?? id;

  it("follows three requests through the boxes, and links to the accuracy page", async () => {
    render(<Workings graph={graph} testCase={tc} result={simulate(graph, tc)} maxRequests={5000} labelOf={label} />);
    expect(screen.getByRole("link", { name: /How accurate is this/ }).getAttribute("href")).toBe("/accuracy");
    expect(within(screen.getByRole("region", { name: "How busy each box is" })).getAllByRole("listitem")).toHaveLength(3);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Follow a request" })); });
    fireEvent.click(screen.getByRole("button", { name: "Slowest 1%" }));
    const hops = within(screen.getByRole("list", { name: "Boxes the request went through" })).getAllByRole("listitem");
    expect(hops[0].textContent).toContain("App server");
    expect(hops[0].textContent).toMatch(/wait .* work .* ms/);
    expect(screen.getByRole("button", { name: "Fast" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("plays each hop in turn, giving even a tiny one a moment", () => {
    const hop = (workMs: number) => ({ nodeId: "a", edgeId: "e", waitMs: 0, workMs, travelMs: 0, alongside: 0 });
    const d = dwell([hop(0.01), hop(100)]);
    expect(d[0]).toBeGreaterThanOrEqual(350);
    expect(progress(d, d[0])).toEqual([1, 0]);
    expect(progress(d, d[0] + d[1])).toEqual([1, 1]);
  });
});
