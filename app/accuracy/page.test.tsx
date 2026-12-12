// @vitest-environment jsdom
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { allProfiles } from "@/src/sim/catalogue";
import { parseSource } from "@/src/workings/facts";
import { loadMeasured } from "@/src/workings/measured";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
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

  it("reads the measured comparison when the file is there, and does without it when not", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "accuracy-"));
    expect(loadMeasured(path.join(dir, "none.json"))).toBeNull();
    const data = { measuredOn: "12 December 2026", machine: "a laptop", rows: [{ component: "Redis", metric: "mean read", unit: "ms", simulated: 0.01, measured: 0.012 }] };
    writeFileSync(path.join(dir, "a.json"), JSON.stringify(data));
    expect(loadMeasured(path.join(dir, "a.json"))).toEqual(data);
  });
});
