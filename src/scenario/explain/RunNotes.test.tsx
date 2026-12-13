// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GraphEdge, GraphNode } from "@/src/contracts/graph";
import { allProfiles } from "@/src/sim";
import { isMeasured, loadMeasured } from "@/src/workings/measured";
import { parseSource } from "@/src/workings/facts";
import { noteInPounds } from "@/src/workings/SourceLink";
import { HowRunWorks, HowRunWorksButton } from "./HowRunWorks";
import { ArrowRunNotes, BoxRunNotes } from "./RunNotes";
import { LOOP_S, RIDES, sceneAt } from "./runScene";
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
    expect(engines).toEqual(["cache", "measured", "queue"]);
    expect(src).not.toMatch(/pglite/i);
  });
});

describe("the scene", () => {
  it("serves one at a time, in order, and makes the bunched ones wait past the limit", () => {
    for (let t = 0; t < LOOP_S; t += 0.05) expect(sceneAt(t).dots.filter((d) => d.at === "box").length).toBeLessThanOrEqual(1);
    expect(RIDES.filter((r) => r.late).length).toBeGreaterThan(0);
    expect(RIDES.filter((r) => !r.late).length).toBeGreaterThan(RIDES.length / 2);
    expect(sceneAt(LOOP_S).done).toHaveLength(RIDES.length);
  });
});
