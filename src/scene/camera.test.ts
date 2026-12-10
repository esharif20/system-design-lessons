import { describe, expect, it } from "vitest";
import { namedInStep, phoneFocusOf } from "./camera";
import type { Entity } from "./types";

const e = (id: string, label: string, aka?: string[]): Entity => ({ id, kind: "vertex", at: [0, 0], label, ...(aka ? { aka } : {}) });
const cast = [e("usa", "United States", ["US"]), e("eu", "Europe"), e("lucy", "Lucy"), e("api", "API")];

describe("phone framing keeps what the step text names", () => {
  const step = { title: "Cypher", body: ["Who was born in the US and lives in Europe?", "Lucy's two paths match."], show: ["usa", "eu", "lucy", "api"], camera: { focus: ["usa", "eu", "lucy", "api"], phoneFocus: ["lucy"] } };

  it("finds labels and other names as whole words", () => {
    expect(namedInStep(step, cast).sort()).toEqual(["eu", "lucy", "usa"]);
    // "API" is not inside "rapid": whole words only.
    expect(namedInStep({ ...step, body: ["A rapid reply."] }, cast)).toEqual([]);
  });

  it("adds every named block to the phone focus, keeping the authored one first", () => {
    expect(phoneFocusOf(step, cast)).toEqual(["lucy", "usa", "eu"]);
  });

  it("leaves hidden blocks out, and uses the full focus when no phone focus is set", () => {
    expect(namedInStep({ ...step, show: ["lucy"] }, cast)).toEqual(["lucy"]);
    expect(phoneFocusOf({ ...step, camera: { focus: step.camera.focus } }, cast)).toEqual(step.camera.focus);
  });
});

describe("phone instance counts", () => {
  it("leave the stage label and become a note", async () => {
    const { describeEntityLabel, offStageCounts } = await import("./labels");
    const api = { id: "api", kind: "app_server", at: [0, 0], label: "Timeline API", instances: 128 } as Entity;
    const view = { show: ["api"], ghost: [], links: {}, flows: [], util: {}, flags: [], held: {}, tags: {} };
    expect(describeEntityLabel(api, view).instancesTag).toBe("×128");
    expect(describeEntityLabel(api, { ...view, countsOff: true }).instancesTag).toBeNull();
    expect(offStageCounts([view], [api])).toEqual([{ id: "api-count", label: "Timeline API", text: "×128 instances" }]);
  });
});
