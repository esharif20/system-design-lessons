// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AskForm } from "./AskForm";
import type { AskResponse } from "./ask";

const hit = { id: "demo.ch1.010", book: "demo", chapter: 1, section: "Describing Load", pageStart: 29, pageEnd: 30, text: "A synthetic passage.", score: 0.03, rank: 1 };

function answerWith(body: AskResponse | { error: string; message: string }, ok = true) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function ask() {
  render(<AskForm book="demo" />);
  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "how does fan-out work" } });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
}

describe("AskForm", () => {
  it("cites each sentence by section and PDF page, and opens the passage on a click", async () => {
    answerWith({ notInBook: false, sentences: [{ text: "Fan-out writes to caches.", cites: [hit.id] }], hits: [hit, { ...hit, id: "demo.ch1.011", pageStart: 31, pageEnd: 31 }] });
    await ask();
    const cite = await screen.findByRole("button", { name: "Describing Load, PDF pp. 29-30" });
    expect(screen.queryByRole("button", { name: /\[\d\]/ })).toBeNull();
    expect(screen.queryByText("A synthetic passage.")).toBeNull();
    fireEvent.click(cite);
    expect(screen.getByText("A synthetic passage.")).toBeTruthy();
    expect(screen.getByText(/Ch\. 1, Describing Load, PDF pp\. 29-30/)).toBeTruthy();
    expect(JSON.parse((fetch as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][1].body as string)).toEqual({ question: "how does fan-out work", book: "demo" });
  });

  it("says when the book does not cover the question", async () => {
    answerWith({ notInBook: true, sentences: [], hits: [] });
    await ask();
    expect(await screen.findByText(/Not in the book/)).toBeTruthy();
  });

  it("shows the API's message on an error", async () => {
    answerWith({ error: "owner_only", message: "Ask the book is for the site owner only." }, false);
    await ask();
    expect((await screen.findByRole("alert")).textContent).toBe("Ask the book is for the site owner only.");
  });
});
