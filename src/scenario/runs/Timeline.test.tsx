// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TestCase } from "@/src/contracts";
import { simulate } from "@/src/sim";
import { mmc } from "@/src/sim/__fixtures__/graphs";
import { Timeline } from "./Timeline";

afterEach(cleanup);

// 9:00 start; the email lands at 9:05 and traffic jumps from 20/s to 150/s for 30 s.
const tc = TestCase.parse({
  id: "email",
  label: "the email lands",
  seed: 1,
  schedule: [{ atS: 300, durationS: 30, rps: 150 }],
  invariants: [{ id: "p99", kind: "p99_below", ms: 200 }],
  load: { rps: 20, durationS: 600, operations: [{ name: "read", share: 1, kind: "read" }] },
});
const run = simulate(mmc(1, 10), tc);
const calm = simulate(mmc(2, 10), tc);

describe("Timeline", () => {
  it("opens on the spike, over the target, with the target line drawn", () => {
    render(<Timeline series={run.series!} checks={tc.invariants} start="09:00" marks={[{ atS: 300, label: "email lands" }]} />);
    expect(screen.getByTestId("timeline-clock").textContent).toMatch(/^09:0[5-6]/);
    expect(screen.getByTestId("readout-p99").textContent).toMatch(/over the 200 ms target/);
    expect(screen.getAllByTestId("target-line").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByTestId("over-target").length).toBeGreaterThan(0);
    expect(screen.getByText("email lands")).toBeTruthy();
    expect(screen.queryByTestId("ghost")).toBeNull();
  });

  it("scrubs to a calm moment and reads it out", () => {
    render(<Timeline series={run.series!} checks={tc.invariants} start="09:00" />);
    fireEvent.change(screen.getByRole("slider"), { target: { value: "10" } });
    expect(screen.getByTestId("timeline-clock").textContent).toBe("09:00:50");
    expect(screen.getByTestId("readout-p99").textContent).not.toMatch(/over/);
    expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toMatch(/^09:00:50: p99, worst operation/);
  });

  it("draws the previous run as a ghost", () => {
    render(<Timeline series={calm.series!} previous={run.series!} checks={tc.invariants} />);
    expect(screen.getAllByTestId("ghost").length).toBe(3);
    expect(screen.getByText("previous run")).toBeTruthy();
  });
});
