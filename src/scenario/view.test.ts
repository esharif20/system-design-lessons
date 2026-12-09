import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { toView } from "./view";

describe("toView", () => {
  it.each(["ddia-1e.1.home-timeline", "ddia-1e.1.llm-latency-budget"])("hides reference names for %s", (id) => {
    const s = loadScenario(id);
    const v = toView(s);
    const json = JSON.stringify(v);
    expect(v.references).toHaveLength(s.referenceSolutions.length);
    for (const r of s.referenceSolutions) {
      expect(json).not.toContain(r.title);
      expect(json).not.toContain(r.whyMd.slice(0, 40));
    }
    expect(json).not.toContain("referenceSolutions");
  });
});
