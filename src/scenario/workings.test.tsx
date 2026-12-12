// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GraphNode } from "@/src/contracts/graph";
import { NodePanel } from "@/src/practice/workspace/NodePanel";
import { allProfiles, simulate } from "@/src/sim";
import { load, readThrough } from "@/src/sim/__fixtures__/graphs";
import { factsFor, machineFor, parseSource } from "@/src/workings/facts";
import { dwell, progress } from "@/src/workings/playback";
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
    expect(card.textContent).toContain("£264.37"); // 3 × $115 at 1.305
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
    const db = box("database", "postgres"); // 8 slots
    expect(machineFor(db, { utilisation: 0.5, throughputRps: 1 })).toMatchObject({ slots: 8, each: 1, shown: 8, busy: 4, waiting: 0 });
    expect(machineFor(db, { utilisation: 1.5, throughputRps: 1 })).toMatchObject({ busy: 8, waiting: 4 });
    expect(machineFor(db, { utilisation: 40, throughputRps: 1 })!.waiting).toBe(8);
    expect(machineFor(box("cdn", "cloudfront"), { utilisation: 0, throughputRps: 1 })).toMatchObject({ slots: 10000, each: 625, shown: 16 });
    // A queue that is full because its consumers are.
    expect(machineFor(box("queue", "sqs", { consumers: 4 }), { utilisation: 0.9, throughputRps: 1 })).toMatchObject({ slots: 4, kind: "consumer" });
  });
});

describe("under the results", () => {
  const graph = readThrough(0.9);
  const tc = load(80, 100, 10);
  const label = (id: string) => ({ app: "App server", cache: "Cache", db: "Database" })[id] ?? id;

  it("follows three requests through the boxes, and links to the accuracy page", async () => {
    render(<Workings graph={graph} testCase={tc} nodes={simulate(graph, tc).nodes} labelOf={label} />);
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
