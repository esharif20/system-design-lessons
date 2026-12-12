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

  it("says a bill above the budget is the spread, not a failed check", () => {
    const budget = { id: "budget", label: "monthly cost under $8000", pass: true, actual: 7244 };
    const over = { ...result({ "read.p99Ms": [20], monthlyCostUsd: [8600, 9300, 9350] }), invariants: [budget] } as SimResult;
    view({ mineResult: over, refResult: over });
    const numbers = screen.getByRole("region", { name: "Numbers" });
    expect(numbers.textContent).toContain("they can read above a limit the design met");
    expect(numbers.textContent).not.toContain("failed");
    cleanup();
    const { samples: _samples, ...single } = mineResult; // practice brings one run: no spread to explain
    void _samples;
    view({ mineResult: single as SimResult, refResult: null });
    expect(screen.getByRole("region", { name: "Numbers" }).textContent).not.toContain("middle of many runs");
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

  describe("a board that fails its checks never wins on p99", () => {
    const check = (id: string, pass: boolean, actual: number, label: string) => ({ id, pass, actual, threshold: 0.01, label });
    const op = (errorRate: number, p99Ms: number) => ({ errorRate, p99Ms, count: 10 });
    const withOps = (p99: [number, number], errors: [number, number], invariants: SimResult["invariants"]): SimResult => ({ ...result({ "read.p99Ms": [p99[0]], "write.p99Ms": [p99[1]] }), invariants, ops: { read: op(errors[0], p99[0]), write: op(errors[1], p99[1]) } as unknown as SimResult["ops"] });
    const good = withOps([20, 8], [0, 0], [check("e", true, 0, "error rate below 1%")]);
    const compare = { results: {}, wins: ["read", "write"].map((o) => ({ a: "mine", b: reference.id, metric: `${o}.p99Ms`, aBetterShare: 1 })) };
    const numbers = () => screen.getByRole("region", { name: "Numbers" });
    const cells = (name: RegExp) => within(screen.getByRole("row", { name })).getAllByRole("cell").map((c) => c.textContent);

    it("says the errors, and compares no p99, when your requests failed", () => {
      view({ compare, refResult: good, mineResult: withOps([1, 2], [1, 1], [check("e", false, 1, "error rate below 1%")]) });
      expect(numbers().textContent).toContain("Yours failed: 100% errors.");
      expect(numbers().textContent).not.toContain("beats yours");
      expect(cells(/p99/)).toEqual(["p99 (read)", "n/a", "20 ms"]);
      expect(cells(/Errors/).slice(1)).toEqual(["100%", "0%"]);
    });

    it("names an operation that got nowhere, though the errors overall are few", () => {
      view({ compare, refResult: good, mineResult: withOps([20, 1], [0, 1], [check("e", true, 0.005, "error rate below 1%")]) });
      expect(numbers().textContent).toContain("Yours failed: 100% errors on write.");
      expect(numbers().textContent).not.toContain("beats yours");
      expect(cells(/Errors/)).toEqual(["Errors (write)", "100%", "0%"]);
    });

    it("names the check when the requests were served but another check failed", () => {
      view({ compare, refResult: good, mineResult: withOps([5, 4], [0, 0], [check("e", true, 0, "error rate below 1%"), check("c", false, 9000, "monthly cost below $5000")]) });
      expect(numbers().textContent).toContain("Yours failed: monthly cost below £3,831.");
      expect(numbers().textContent).not.toContain("beats yours");
      expect(cells(/p99/)).toEqual(["p99 (read)", "5 ms", "20 ms"]);
    });

    it("says it of a reference that fails too", () => {
      view({ compare, mineResult: good, refResult: withOps([1, 1], [0.4, 0.4], [check("e", false, 0.4, "error rate below 1%")]) });
      expect(numbers().textContent).toContain("The reference failed: 40% errors.");
      expect(numbers().textContent).not.toContain("beats yours");
      expect(cells(/p99/)).toEqual(["p99 (read)", "20 ms", "n/a"]);
    });

    it("still gives the share when both boards meet every check", () => {
      view({ compare, refResult: good, mineResult: good });
      expect(numbers().textContent).toContain("The reference beats yours on p99 in 0% of runs.");
      expect(numbers().textContent).not.toContain("failed");
    });
  });

  it("does not claim the same load for runs on different seeds", () => {
    view({ refResult: { ...refResult, seed: 8 } });
    expect(screen.queryByText(/Same load for both/)).toBeNull();
  });
});
