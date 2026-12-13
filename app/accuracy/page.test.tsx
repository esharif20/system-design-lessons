// @vitest-environment jsdom
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allProfiles } from "@/src/sim/catalogue";
import { parseSource } from "@/src/workings/facts";
import { loadMeasured } from "@/src/workings/measured";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { Comparison } from "./Comparison";
import AccuracyPage from "./page";

afterEach(cleanup);

describe("the accuracy page", () => {
  it("states the error band and lists every component with a sourced profile", () => {
    const { container } = render(<AccuracyPage />);
    expect(container.textContent).toContain("Rankings are reliable.");
    expect(container.textContent).toContain("20–50%");
    const real = allProfiles().filter((p) => p.type !== "client" && p.id !== "generic");
    for (const t of new Set(real.map((p) => p.type))) expect(screen.getByRole("heading", { name: TYPE_LABEL[t] })).toBeTruthy();
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    for (const p of real) expect(hrefs).toContain(parseSource(p.defaults.source).href);
  });

  it("says which products were measured and which rest on published figures, once there are results", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "accuracy-"));
    mkdirSync(path.join(dir, "docs"));
    writeFileSync(path.join(dir, "docs/accuracy.json"), JSON.stringify({ measuredOn: "12 December 2026", machine: "a laptop", rows: [{ part: "service", component: "Redis", profile: "cache/redis", metric: "GET", unit: "ms", simulated: 0.01, measured: 0.012 }] }));
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(dir);
    render(<AccuracyPage />);
    cwd.mockRestore();
    expect(screen.getByText("Measured", { selector: "p" }).parentElement!.textContent).toMatch(/^Redis/); // only the one
    expect(screen.getByText(/S3/, { selector: "p" }).parentElement!.textContent).toContain("Worked out from published figures");
  });

  it("reads the measured comparison when the file is there, and does without it when not", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "accuracy-"));
    expect(loadMeasured(path.join(dir, "none.json"))).toBeNull();
    const data = { measuredOn: "12 December 2026", machine: "a laptop", rows: [{ part: "service", component: "Redis", metric: "GET", unit: "ms", simulated: 0.01, range: { low: 0.005, high: 0.05 }, measured: 0.012 }] };
    writeFileSync(path.join(dir, "a.json"), JSON.stringify(data));
    const measured = loadMeasured(path.join(dir, "a.json"))!;
    expect(measured).toEqual(data);
    render(<Comparison measured={measured} />);
    expect(screen.getByRole("row", { name: /Redis, GET/ }).textContent).toBe("Redis, GET0.01 ms (0.005–0.05)0.012 ms17% under");
    expect(screen.queryByRole("region", { name: "One box under a rising load" })).toBeNull(); // no rows for it
  });
});
