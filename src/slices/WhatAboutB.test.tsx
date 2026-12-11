// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { analyse } from "@/src/sim";
import { simulate } from "@/src/sim/des";
import { ledgerKey } from "./ledger";
import { WhatAboutB } from "./WhatAboutB";

const s = loadScenario("slice.video-streaming.play-position.senior");
const ref = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const run = { simulate: async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests }), analyse: async (g: DesignGraph, tc: TestCase) => analyse(g, tc) };
const base = "slice.video-streaming.play-position";
const card = (graph: DesignGraph, seed = 1, onShow = vi.fn()) =>
  render(<WhatAboutB pairs={s.pairs} graph={graph} cases={s.testCases} sliceBase={base} seed={seed} level="senior" labelOf={(id) => `Box ${id}`} onShow={onShow} run={run} />);

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("What about B?", () => {
  it("says it is practice, asks for a prediction, then runs A beside B and sweeps to the flip point", async () => {
    const t = loadScenario("slice.ticketing.event-page.senior");
    const tb = "slice.ticketing.event-page";
    const cached = t.referenceSolutions.find((r) => r.id === "cached")!.graph;
    const open = (seed: number) => {
      const v = loadScenario(seed === 1 ? "slice.ticketing.event-page.senior" : `slice.ticketing.event-page.senior@${seed}`);
      return render(<WhatAboutB pairs={v.pairs} graph={cached} cases={v.testCases} sliceBase={tb} seed={seed} level="senior" labelOf={(id) => id} run={run} />);
    };
    open(1);
    expect(screen.getByText(/never change your grade or your attempt record/)).toBeTruthy();
    const go = screen.getByRole("button", { name: "Run A and B" });
    expect(go).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "B" }));
    fireEvent.click(go);
    await waitFor(() => expect(screen.getByText("B wins on your board.")).toBeTruthy(), { timeout: 30_000 });
    expect(screen.getByText("As you predicted.")).toBeTruthy();
    expect(screen.getByText(/^B wins above [\d,]+ hold attempts a second\.$/)).toBeTruthy();
    expect(screen.getByText(/This variant runs at 12,500 hold attempts a second/)).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(1 + t.testCases.length + t.pairs[0].sweep!.steps);

    fireEvent.click(screen.getByRole("button", { name: t.pairs[0].b.title }));
    const kept = JSON.parse(window.localStorage.getItem(ledgerKey(tb))!);
    expect(kept["waiting-room"]).toMatchObject({ choice: "b", predicted: "b", winner: "b", valueAtChoice: 12500, seed: 1, level: "senior" });
    cleanup();

    // Another variant (400,000 buyers retrying every 5 s: 8,000 holds a second) asks first whether
    // the choice still holds at its own number.
    open(5);
    expect(screen.getByText(/^Last time you chose B at 12,500 hold attempts a second\. This variant runs at 8,000 hold attempts a second, on the same side of the flip point/)).toBeTruthy();
  }, 60_000);

  it("says why B cannot go on a board that is B already, and points at the box", async () => {
    const onShow = vi.fn();
    card(ref("cache-and-log"), 1, onShow);
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    fireEvent.click(screen.getByRole("button", { name: "Run A and B" }));
    await waitFor(() => expect(screen.getByText(/B cannot go on this board\. Your board already has a queue/)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Box queue" }));
    expect(onShow).toHaveBeenCalledWith("queue");
  });

  it("offers each pair, and a pair the sim cannot sweep says its flip in words", async () => {
    card(ref("one-database"));
    fireEvent.click(screen.getByRole("tab", { name: s.pairs[1].b.title }));
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    fireEvent.click(screen.getByRole("button", { name: "Run A and B" }));
    await waitFor(() => expect(screen.getByText("B wins on your board.")).toBeTruthy(), { timeout: 30_000 });
    expect(screen.getByText("Not what you predicted.")).toBeTruthy();
    expect(screen.getByText(s.pairs[1].flipMd)).toBeTruthy();
  }, 60_000);
});
