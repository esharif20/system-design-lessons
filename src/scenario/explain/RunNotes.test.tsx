// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { COMPONENT_TYPES } from "@/src/contracts/components";
import { GraphEdge, GraphNode } from "@/src/contracts/graph";
import { RUN_REQUESTS } from "@/src/problems/feedback";
import { allProfiles } from "@/src/sim";
import { mulberry32, serviceDraw } from "@/src/sim/rng";
import { isMeasured, loadMeasured } from "@/src/workings/measured";
import { parseSource } from "@/src/workings/facts";
import { noteInPounds } from "@/src/workings/SourceLink";
import { ENGINES, HowRunWorks, HowRunWorksButton, RealEngines } from "./HowRunWorks";
import { ArrowRunNotes, BoxRunNotes } from "./RunNotes";
import { LOOP_S, PLACES, RIDES, sceneAt, TYPICAL_S } from "./runScene";
import { timedRows } from "./words";

beforeEach(() => {
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);
const box = (type: string, profile: string, params = {}) => GraphNode.parse({ id: "n", type, profile, params });
const arrow = (over = {}) => GraphEdge.parse({ id: "e", from: "a", to: "b", ...over });
const text = () => document.body.textContent!;
const app = { type: "app_server", label: "API" } as const;
const queue = { type: "queue", label: "Orders queue" } as const;
// "redis_token_bucket", "http1_json": an id, never a word people write. Source links may hold them.
const RAW = /[a-z0-9]+_[a-z0-9]+/;

describe("the box section", () => {
  it("gives the product, its time, how much it works on at once, its cost, and what was measured", () => {
    render(<BoxRunNotes node={box("database", "postgres")} />);
    expect(text()).toContain("Read: 0.5 ms typical, 0.1–2 ms");
    expect(text()).toContain("8 at a time");
    expect(text()).toContain("£191.57");
    expect(text()).toMatch(/measured it on real software:.*Read by primary key.*0\.017 ms, against 0\.5 ms in the run/);
    expect(document.querySelector('a[href="/accuracy"]')).toBeTruthy();
    expect(text()).toContain("whether it stays correct, is for the review");
  });

  it("says measured for exactly the products the accuracy page does", () => {
    const measured = loadMeasured();
    for (const p of allProfiles()) expect(timedRows({ type: p.type, profile: p.id }).length > 0, `${p.type}/${p.id}`).toBe(isMeasured(measured, p));
  });

  it("claims no product's figure for a generic box or a time set by hand", () => {
    render(<BoxRunNotes node={box("database", "generic")} />);
    expect(text()).toContain("It stands for no product");
    cleanup();
    render(<BoxRunNotes node={box("app_server", "node", { serviceMs: 7 })} />);
    expect(text()).toContain("The time set on this box");
    expect(text()).not.toContain("real software");
  });

  it("gives the problem's own reason only when it is handed one", () => {
    render(<BoxRunNotes node={box("load_balancer", "nginx")} review="One pool." />);
    expect(text()).toContain("Every check passes without it.");
    expect(text()).toContain("One pool.");
    cleanup();
    render(<BoxRunNotes node={box("load_balancer", "nginx")} />);
    expect(text()).not.toContain("passes without it");
  });

  it("shows source prices in pounds, with the provider's own figure to check", () => {
    const { text, site } = parseSource("https://aws.amazon.com/s3/pricing/ (S3 Standard: $0.023 per GB-month for the first 50 TB)");
    expect(noteInPounds({ text, site })).toBe("S3 Standard: 1.8p per GB-month for the first 50 TB (AWS lists $0.023)");
    expect(noteInPounds({ text: "$1 input, $5 output", site: "Anthropic pricing" })).toBe("77p input, £3.83 output (Anthropic lists $1 and $5)");
    expect(noteInPounds({ text: "one thread" })).toBe("one thread");
  });

  it("shows no raw ids, for every product", () => {
    for (const p of allProfiles()) {
      render(<BoxRunNotes node={box(p.type, p.id)} />);
      const own = [...document.querySelectorAll("summary, h3, p, dt, dd.t-ui")].map((e) => e.textContent).join(" | ");
      expect(own, `${p.type}/${p.id}`).not.toMatch(RAW);
      cleanup();
    }
  });
});

describe("the arrow section", () => {
  it("says whether the caller waits, and what the trip adds", () => {
    render(<ArrowRunNotes edge={arrow()} from={app} to={{ type: "database", label: "Orders" }} />);
    expect(text()).toContain("The caller waits for Orders to reply.");
    expect(text()).toContain("Adds 1 ms there and back, typically (0.4–3 ms). JSON over HTTP.");
    expect(text()).not.toMatch(RAW);
  });

  it("says plainly when async work can be lost, and that a queue holds it", () => {
    render(<ArrowRunNotes edge={arrow({ async: true })} from={app} to={app} />);
    expect(text()).toContain("nothing holds the work. If API is down or full, the work is lost and the request counts as failed.");
    cleanup();
    render(<ArrowRunNotes edge={arrow({ async: true })} from={app} to={queue} />);
    expect(text()).toContain("Orders queue holds the work until something takes it");
    expect(text()).not.toContain("down or full");
  });

  it("knows an arrow out of a queue runs after the reply", () => {
    render(<ArrowRunNotes edge={arrow({ protocol: "inproc" })} from={queue} to={app} />);
    expect(text()).toContain("Nobody is waiting");
    expect(text()).toContain("None: both ends are in the same process.");
  });
});

describe("how the run works", () => {
  it("opens from its button, with the diagram and the engines", () => {
    render(<HowRunWorksButton />);
    expect(document.querySelector("[data-how-run-works]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How the run works" }));
    expect(document.querySelector("[data-how-run-works] svg")).toBeTruthy();
    expect(text()).toContain("Not a Redis server");
    expect(text()).toContain("Databases, search, file stores and AI modelsCounted, not run");
    expect(text()).toContain("Run for real doesn't use it");
    expect(text()).not.toMatch(RAW);
  });

  it("stands still with reduced motion, showing the line and every time", () => {
    render(<HowRunWorks />);
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(document.querySelectorAll('[data-dot="line"]').length).toBeGreaterThan(1);
    expect(document.querySelectorAll("[data-late]")).toHaveLength(RIDES.length);
  });

  // The words name a cache and a queue engine and no database. A new engine must be described too.
  it("names every engine Run for real imports", () => {
    const src = readFileSync("src/labs/design/run.ts", "utf8");
    const engines = [...src.matchAll(/from "\.\.\/(\w+)"/g)].map((m) => m[1]).sort();
    expect(engines).toEqual(["cache", "che", "measured", "queue"]); // che and measured only work out rates
    expect(src).not.toMatch(/pglite/i);
  });
});

describe("the scene", () => {
  it("never works on more than its places, and only makes a request wait when they are all taken", () => {
    for (let t = 0; t < LOOP_S; t += 0.05) {
      const box = sceneAt(t).dots.filter((d) => d.at === "box");
      expect(box.length).toBeLessThanOrEqual(PLACES);
      expect(new Set(box.map((d) => d.slot)).size).toBe(box.length);
      if (sceneAt(t).dots.some((d) => d.at === "line")) expect(box.length).toBe(PLACES);
    }
    expect(PLACES).toBeGreaterThan(1);
    expect(sceneAt(LOOP_S).done).toHaveLength(RIDES.length);
  });

  it("varies as the simulator's times do: most under the typical time, a few far over, and those miss the limit", () => {
    const quick = RIDES.filter((r) => r.work < TYPICAL_S).length;
    expect(quick).toBeGreaterThan(RIDES.length / 2);
    expect(Math.max(...RIDES.map((r) => r.work))).toBeGreaterThan(3 * TYPICAL_S);
    expect(RIDES.filter((r) => r.late).length).toBe(1);
  });
});

// The review of GH-122 (.tsf/review/GH-122.md): each claim is held to the code it describes.
describe("the claims match the code", () => {
  it("1: says times vary a lot, as the simulator draws them", () => {
    const rng = mulberry32(1);
    const draws = Array.from({ length: 50_000 }, () => serviceDraw(rng, 1, 1));
    expect(draws.filter((d) => d < 1).length / draws.length).toBeGreaterThan(0.6); // "most are quicker"
    expect(draws.filter((d) => d > 3).length / draws.length).toBeCloseTo(0.05, 2); // "about 1 in 20 takes over three times as long"
    render(<HowRunWorks />);
    expect(text()).toContain("A box works on several at once");
    expect(text()).toContain("a few take several times longer");
    expect(text()).not.toContain("a little more or less");
    for (const p of allProfiles().filter((x) => x.type !== "client")) {
      cleanup();
      render(<BoxRunNotes node={box(p.type, p.id)} />);
      expect(text(), `${p.type}/${p.id}`).toContain(p.serviceCv === 1 ? "about 1 in 20 takes over three times as long" : "usually within a third of it");
    }
  });

  it("2: says which run each figure comes from", () => {
    render(<HowRunWorks />);
    expect(text()).toContain("One run of about 5,000 requests");
    expect(RUN_REQUESTS).toBe(5000);
    expect(readFileSync("src/slices/BuildMode.tsx", "utf8")).toContain("const MAX_REQUESTS = 5000;");
    expect(text()).toContain("one longer run of up to 50,000 requests");
    expect(text()).toContain("the middle of 20 shorter runs that vary both");
    const drawer = readFileSync("src/scenario/RunDrawer.tsx", "utf8");
    expect(drawer).toContain("const RUNS = 20;");
    expect(drawer).toContain("await judgedRun(sim.current!, graph, tc, opts)");
  });

  it("4: has a row for every kind of box", () => {
    const named = ENGINES.flatMap((e) => e.types);
    expect([...named].sort()).toEqual(COMPONENT_TYPES.filter((t) => t !== "client").sort());
    render(<RealEngines />);
    for (const e of ENGINES) expect(text()).toContain(e.box + e.how);
    expect(text()).toContain("Requests over the limit are turned away");
  });

  it("5: says the client's arrow adds the usual trip, and only the internet is left out", () => {
    render(<BoxRunNotes node={box("client", "browser")} />);
    expect(text()).toContain("Its arrow adds the same short network trip as any other");
    expect(text()).toContain("the real trip across the internet, often tens of milliseconds, is left out");
  });

  it("6: calls the times worked out, never published", () => {
    render(<><HowRunWorks /><BoxRunNotes node={box("database", "postgres")} /><BoxRunNotes node={box("object_store", "s3")} /></>);
    expect(text()).not.toMatch(/uses the published figure|come from published|Published figures only/);
    expect(text().match(/worked out from published figures/gi)).toHaveLength(3);
  });
});
