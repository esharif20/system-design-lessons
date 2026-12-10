// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadProblem } from "@/src/problems/load";
import type { ProblemFeedback } from "@/src/problems/feedback";
import { ApproachCard } from "./ApproachCard";
import { Reveal } from "./Reveal";

afterEach(cleanup);

it("offers a comparison for each approach, and none for a wrong turn", () => {
  const problem = loadProblem("one-database-melts");
  const onCompare = vi.fn();
  render(<Reveal problem={problem} why={{}} terms={[]} onCompare={onCompare} />);
  const approaches = within(screen.getByRole("region", { name: "Other approaches" }));
  const buttons = approaches.getAllByRole("button", { name: "Compare with yours" });
  expect(buttons).toHaveLength(problem.approaches.length);
  expect(within(screen.getByRole("region", { name: "Common wrong turns" })).queryByRole("button", { name: "Compare with yours" })).toBeNull();
  fireEvent.click(buttons[0]);
  expect(onCompare).toHaveBeenCalledWith("cache-aside");
});

it("offers it on the learner's own approach only when the design matched one", () => {
  const onCompare = vi.fn();
  const card = (match: ProblemFeedback["match"]) => (
    <ApproachCard feedback={{ match, tags: [], results: [], passed: true, probes: [], lines: [], notes: [], values: {} }} unchanged={false} terms={[]} onCompare={onCompare} />
  );
  const { rerender } = render(card({ kind: "other", id: "approach:other" }));
  expect(screen.queryByRole("button", { name: "Compare with yours" })).toBeNull();
  rerender(card({ kind: "approach", id: "shard" }));
  fireEvent.click(screen.getByRole("button", { name: "Compare with yours" }));
  expect(onCompare).toHaveBeenCalledWith("shard");
});
