import { describe, expect, it } from "vitest";
import { checkModel } from "./modelCheck";

describe("checkModel", () => {
  it("returns verdicts and the checks left for submit, and nothing else from the hidden file", async () => {
    const r = await checkModel("ddia-1e.2.graph-or-not", null);
    expect(r.requirements.map((x) => [x.id, x.pass])).toEqual([["one-query-pymk", false], ["one-query-climb", false], ["one-query-card", false]]);
    expect(r.onSubmit.map((x) => x.id)).toEqual(["any-depth"]);
    expect(JSON.stringify(r)).not.toContain("guide");
    expect(Object.keys(r.onSubmit[0])).toEqual(["id", "check"]);
  });
});
