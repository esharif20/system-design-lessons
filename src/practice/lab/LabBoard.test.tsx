// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPlan } from "@/src/labs/pg";
import type { PgReply, PgRequest } from "@/src/labs/pg.worker";
import { loadProblem } from "@/src/problems/load";
import { labChips } from "./LabBoard";
import { PgLab } from "./PgLab";
import { candidatesOf, queryFor } from "@/src/labs/grade";

const problem = loadProblem("daily-store-dashboard");
const sent: PgRequest[] = [];
const scan = readPlan({ "Node Type": "Seq Scan", "Relation Name": "sales", "Actual Rows": 10_000, "Actual Loops": 1, "Rows Removed by Filter": 190_000, "Shared Hit Blocks": 1_274 }, 9);
const view = readPlan({ "Node Type": "Seq Scan", "Relation Name": "daily_store_totals", "Actual Rows": 50, "Actual Loops": 1, "Rows Removed by Filter": 950, "Shared Hit Blocks": 6 }, 0.2);

class FakeWorker {
  onmessage: ((e: MessageEvent<PgReply>) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(m: PgRequest) {
    sent.push(m);
    const reply: PgReply = m.type === "open" ? { id: m.id, type: "ready", loadMs: 1, setupMs: 1 } : { id: m.id, type: "plan", explained: m.query.includes("daily_store_totals") ? view : scan, indexMs: 1 };
    setTimeout(() => this.onmessage?.({ data: reply } as MessageEvent<PgReply>));
  }
  terminate() {}
}

beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("offers every design's index and runs a view's own query once it is built", async () => {
  const spec = { ...problem.lab!.pg!, indexes: candidatesOf(problem) };
  render(<PgLab lab={spec} queryOf={(chosen) => queryFor(problem, chosen)} />);
  fireEvent.click(screen.getByRole("button", { name: /Load Postgres/ }));
  const boxes = await screen.findAllByRole("button", { name: /^CREATE/, pressed: false });
  expect(boxes).toHaveLength(4); // date, covering, view, store
  await screen.findByText("1,274");
  expect(sent.at(-1)).toMatchObject({ type: "run", query: problem.lab!.pg!.query, indexes: [] });
  fireEvent.click(screen.getByRole("button", { name: /MATERIALIZED VIEW/ }));
  await screen.findByText("6");
  expect((sent.at(-1) as { query: string }).query).toMatch(/FROM daily_store_totals/);
});

it("turns verdicts into requirement chips", () => {
  const chips = labChips(problem, [{ id: "one-day", label: "", passed: true }, { id: "reads-totals", label: "", passed: false }]);
  expect(chips.map((c) => [c.invariantId, c.status])).toEqual([["one-day", "pass"], ["reads-totals", "fail"]]);
  expect(labChips(problem).every((c) => c.status === "idle")).toBe(true);
});

// Neon labs review #2: the starting settings' own run is not the learner's answer, so it is not red.
it("keeps chips neutral, with the live value, until the learner acts", () => {
  const verdicts = [{ id: "one-day", label: "", passed: false, actual: "47.7 / 10" }, { id: "reads-totals", label: "", passed: true }];
  const before = labChips(problem, verdicts, false);
  expect(before.map((c) => c.status)).toEqual(["idle", "idle"]);
  expect(before[0].actual).toBe("47.7 / 10");
  expect(labChips(problem, verdicts, true).map((c) => c.status)).toEqual(["fail", "pass"]);
});
