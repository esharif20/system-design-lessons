import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SpotlightCard from "./SpotlightCard";

describe("copied React Bits", () => {
  it("every file carries the licence header", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = __dirname;
    const files = readdirSync(dir).filter((f) => /^[A-Z].*\.tsx$/.test(f));
    expect(files.length).toBeGreaterThanOrEqual(7);
    for (const f of files) expect(readFileSync(`${dir}/${f}`, "utf8")).toContain("MIT + Commons Clause");
  });

  it("SpotlightCard renders its children on the server", () => {
    expect(renderToStaticMarkup(<SpotlightCard>hello</SpotlightCard>)).toContain("hello");
  });
});
