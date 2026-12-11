// @vitest-environment jsdom
// Neon labs review #5: a scrolling pane says there is more below, and stops saying so at the end.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useMoreBelow } from "./useMoreBelow";

afterEach(cleanup);
function Pane() {
  const ref = useMoreBelow<HTMLDivElement>();
  return <div ref={ref} data-testid="pane" />;
}
const size = (el: HTMLElement, scrollHeight: number, clientHeight: number, scrollTop = 0) => {
  Object.defineProperty(el, "scrollHeight", { configurable: true, value: scrollHeight });
  Object.defineProperty(el, "clientHeight", { configurable: true, value: clientHeight });
  el.scrollTop = scrollTop;
};

it("marks a pane with content below the fold, and clears it at the end", () => {
  const { getByTestId } = render(<Pane />);
  const el = getByTestId("pane");
  size(el, 1200, 800);
  act(() => { el.dispatchEvent(new Event("scroll")); });
  expect(el.hasAttribute("data-more")).toBe(true);
  size(el, 1200, 800, 400);
  act(() => { el.dispatchEvent(new Event("scroll")); });
  expect(el.hasAttribute("data-more")).toBe(false);
});

it("leaves a pane that fits alone", () => {
  const { getByTestId } = render(<Pane />);
  const el = getByTestId("pane");
  size(el, 600, 800);
  act(() => { el.dispatchEvent(new Event("scroll")); });
  expect(el.hasAttribute("data-more")).toBe(false);
});
