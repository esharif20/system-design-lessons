// @vitest-environment jsdom
// GH-90: a practice probe plays on the learner's own design, as Break it does on the capstones.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DesignGraph, SimResult } from "@/src/contracts";
import type { ProblemFeedback } from "@/src/problems/feedback";
import { ApproachCard } from "./ApproachCard";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const graph = {
  version: 1,
  nodes: [
    { id: "app", type: "app_server", profile: "generic", params: {} },
    { id: "cache", type: "cache", profile: "generic", params: {} },
  ],
  edges: [{ id: "e1", from: "app", to: "cache", protocol: "http1_json", fanout: 1, order: 0, async: false }],
} as DesignGraph;
const result = (u: number): SimResult => ({ ops: {}, invariants: [], nodes: [{ id: "app", utilisation: u, throughputRps: 100, bottleneck: true }, { id: "cache", utilisation: 0.2, throughputRps: 100, bottleneck: false }] }) as unknown as SimResult;
const feedback = { match: { kind: "approach", id: "a" }, tags: [], results: [result(0.4)], passed: true, probes: [{ id: "kill", label: "Kill the cache", lessonMd: "x", result: result(1.3), passed: false }], lines: [], notes: [], values: {} } as unknown as ProblemFeedback;

it("plays each probe that ran on the design, when given the design", () => {
  const { container } = render(<ApproachCard feedback={feedback} unchanged={false} terms={[]} replay={{ graph, downOf: () => ["cache"] }} />);
  expect(container.querySelector("[data-break-replay]")).toBeTruthy();
  expect(screen.getByText("After: Kill the cache")).toBeTruthy();
});

it("shows no replay without the design", () => {
  const { container } = render(<ApproachCard feedback={feedback} unchanged={false} terms={[]} />);
  expect(container.querySelector("[data-break-replay]")).toBeNull();
});
