// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ProblemCards } from "./ProblemCards";

afterEach(cleanup);

it("marks an interview slice apart from a short problem", () => {
  const rows = [{ id: "s", title: "Slice", status: "new" as const, product: "Video" }, { id: "p", title: "Drill", status: "new" as const }];
  render(<ProblemCards rows={rows} numberOf={new Map()} category={() => "x"} href={(id) => `/${id}`} upNext={undefined} />);
  expect(screen.getByRole("link", { name: /Slice/ }).textContent).toContain("Interview or Build");
  expect(screen.getByRole("link", { name: /Drill/ }).textContent).not.toContain("Interview or Build");
});
