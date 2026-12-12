// Build mode renders on the server (no window there): the board waits for the browser.
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { toView } from "@/src/scenario/view";
import { buildDoc } from "./doc";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("@/src/content/hidden");
const { BuildMode } = await import("./BuildMode");

describe("build mode on the server", () => {
  it("renders the doc and run bar without touching window", () => {
    expect(typeof window).toBe("undefined");
    const id = "slice.video-streaming.play-position.senior";
    const pub = loadScenario(id);
    const html = renderToString(<BuildMode doc={buildDoc(pub, loadHidden(id))} scenario={{ ...toView(pub), id: `${id}:build` }} interviewHref="/x" />);
    expect(html).toContain("Play and resume at the evening peak");
    expect(html).toContain("Run the checks");
    expect(html).toContain('aria-busy="true"');
  });
});
