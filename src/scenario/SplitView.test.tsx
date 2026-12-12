// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import type { SimResult } from "@/src/contracts";
import { publicReferences } from "@/src/content/public";
import { SplitView } from "./SplitView";
import { toView } from "./view";

// Excalidraw needs a canvas: the boards are replaced by what they were asked to mark.
vi.mock("./ReadOnlyLoader", () => ({
  ReadOnlyLoader: ({ source, marks }: { source: { kind: string }; marks?: string[] }) => <div data-testid={`board-${source.kind}`}>{marks?.join(",")}</div>,
}));
afterEach(cleanup);

const reference = loadScenario("ddia-1e.1.home-timeline").referenceSolutions.find((r) => r.graph.nodes.some((n) => n.type === "cache"))!;
const mineGraph = { version: 1 as const, nodes: [...reference.graph.nodes.filter((n) => n.type !== "cache"), { id: "mine_q", type: "rate_limiter" as const, profile: "generic", params: {} }], edges: [] };

const result = (samples: Record<string, number[]>): SimResult =>
  ({ testCaseId: "peak", seed: 7, monthlyCostUsd: 100, ops: {}, nodes: [], invariants: [], samples }) as unknown as SimResult;
// The learner's worst operation is "read"; the reference's worst is "write".
const mineResult = result({ "read.p99Ms": [900], "write.p99Ms": [100] });
const refResult = result({ "read.p99Ms": [20], "write.p99Ms": [300] });

const view = (over: Partial<Parameters<typeof SplitView>[0]> = {}) =>
  render(<SplitView mineElements={[]} mineGraph={mineGraph} mineResult={mineResult} reference={reference} refResult={refResult} testCaseLabel="Evening peak" onClose={() => {}} {...over} />);

describe("compare view", () => {
  it("marks the reference's missing parts and the learner's extras, and says them in words", () => {
    view();
    expect(screen.getByTestId("board-graph").textContent).toBe(reference.graph.nodes.filter((n) => n.type === "cache").map((n) => n.id).join(","));
    expect(screen.getByTestId("board-elements").textContent).toBe("mine_q");
    const differs = screen.getByRole("region", { name: "What differs" });
    expect(differs.textContent).toContain("The reference puts a cache");
    expect(differs.textContent).toContain("Not in the reference: a rate limiter.");
    expect(differs.textContent).toContain(reference.whyMd);
  });

  it("names the boxes the run cannot test, with the reason (GH-115)", () => {
    const s = loadScenario("slice.url-shortener.redirect-storm.mid");
    expect(JSON.stringify(toView(s))).not.toContain(s.reviewOnly![0].why); // never before submit
    const best = publicReferences(s.referenceSolutions, s.reviewOnly).find((r) => r.id === "full-design")!;
    view({ reference: best });
    const differs = screen.getByRole("region", { name: "What differs" });
    expect(differs.textContent).toContain("Checked by the review, not the run");
    for (const r of s.reviewOnly!) expect(differs.textContent).toContain(`${r.label}. ${r.why}`);
    cleanup();
    view({ reference: publicReferences(s.referenceSolutions, s.reviewOnly)[0] });
    expect(screen.queryByText("Checked by the review, not the run")).toBeNull();
  });

  it("opens a reference too wide for half the page on its own, with your board a tab away (GH-120)", () => {
    view();
    expect(screen.getAllByRole("tab", { selected: true })[0].textContent).toBe("Reference");
    const mine = screen.getByTestId("board-elements").parentElement!;
    expect(mine.className).toContain("hidden");
    fireEvent.click(screen.getAllByRole("tab", { name: "Your board" })[0]);
    expect(mine.className).not.toContain("hidden");
    expect(screen.getByTestId("board-graph").parentElement!.className).toContain("hidden");
    fireEvent.click(screen.getAllByRole("tab", { name: "Side by side" })[0]);
    expect(screen.getByTestId("board-graph").parentElement!.className).not.toContain("hidden");
  });

  it("reads both p99s at the learner's worst operation", () => {
    view();
    const row = screen.getByRole("row", { name: /p99/ });
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["p99 (read)", "900 ms", "20 ms"]);
    expect(screen.getByText("Same load for both: Evening peak")).toBeTruthy();
  });

  it("reads both error rates at the same operation as p99", () => {
    const ops = (read: number, write: number) => ({ read: { errorRate: read }, write: { errorRate: write } }) as unknown as SimResult["ops"];
    view({ mineResult: { ...mineResult, ops: ops(0.02, 0.5) }, refResult: { ...refResult, ops: ops(0.01, 0.9) } });
    const row = screen.getByRole("row", { name: /Errors/ });
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["Errors (read)", "2%", "1%"]);
  });

  it("does not claim the same load for runs on different seeds", () => {
    view({ refResult: { ...refResult, seed: 8 } });
    expect(screen.queryByText(/Same load for both/)).toBeNull();
  });
});
