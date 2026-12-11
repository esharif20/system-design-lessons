// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { Markdown } from "./BriefPanel";

afterEach(cleanup);
it("renders numbered and bullet lists as lists", () => {
  const { container } = render(<Markdown md={"Steps:\n\n1. Input check\n2. Plan\n3. Answer\n\n- one\n- two"} />);
  expect(container.querySelectorAll("ol li")).toHaveLength(3);
  expect(container.querySelectorAll("ul li")).toHaveLength(2);
});
it("turns the llm context card's numbered steps into a list", () => {
  const { container } = render(<Markdown md={loadScenario("ddia-1e.1.llm-latency-budget").contextMd} />);
  expect(container.querySelectorAll("ol li").length).toBeGreaterThanOrEqual(3);
});
