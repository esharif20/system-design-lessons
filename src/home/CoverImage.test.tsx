// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CoverImage } from "@/src/ui/CoverImage";

afterEach(cleanup);

describe("CoverImage", () => {
  it("shows the title when the cover service fails", () => {
    render(<CoverImage bookId="ai-engineering" title="AI Engineering" />);
    const img = screen.queryByRole("img");
    if (img) fireEvent.error(img); // jsdom may already have counted the unloaded image as failed
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("AI Engineering").getAttribute("aria-hidden")).toBe("false");
  });
});
