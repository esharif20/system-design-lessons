import { describe, expect, it, vi } from "vitest";
import { swapUnload } from "./noUnload";

describe("swapUnload", () => {
  it("listens for pagehide where unload was asked for, and removes the same listener", () => {
    const add = vi.fn();
    const remove = vi.fn();
    const target = { addEventListener: add, removeEventListener: remove };
    swapUnload(target);
    const fn = () => {};
    target.addEventListener("unload", fn);
    target.removeEventListener("unload", fn);
    target.addEventListener("resize", fn);
    expect(add.mock.calls.map((c) => c[0])).toEqual(["pagehide", "resize"]);
    expect(remove.mock.calls[0].slice(0, 2)).toEqual(["pagehide", fn]);
  });
});
