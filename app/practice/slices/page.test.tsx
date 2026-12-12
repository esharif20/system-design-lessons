// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SlicesPage from "./page";

afterEach(cleanup);

describe("/practice/slices", () => {
  it("lists each slice under its product with both modes at every level", () => {
    render(<SlicesPage />);
    const product = screen.getByRole("region", { name: "Video streaming" });
    const card = within(product).getByRole("heading", { name: "Play and resume" }).closest("li")!;
    const rows = within(card).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["Mid-level", "Senior", "Staff"]);
    expect(within(rows[2]).getByRole("link", { name: "Start the round" }).getAttribute("href")).toBe("/practice/slices/video-streaming/play-position?level=staff");
    expect(within(rows[0]).getByRole("link", { name: "Open build mode" }).getAttribute("href")).toBe("/practice/slices/video-streaming/play-position?level=mid&mode=build");
    expect(within(rows[0]).getByRole("link", { name: "Open build mode" }).className).toContain("border");
    expect(product.parentElement!.className).toContain("lg:grid-cols-2");
    expect(screen.getByText("Staff", { selector: "p span" }).closest("p")!.textContent).toContain("within a budget");
    expect(card.textContent).toMatch(/runs at 1\/200 of real scale/);
  });
});
