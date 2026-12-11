// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadTerms } from "@/src/content";
import { parseLesson } from "@/src/scene/lesson";
import { chapterScenarios } from "./data";
import { PracticeChip } from "./PracticeChip";

vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));
afterEach(cleanup);

it("does not repeat a chip the previous lesson step already offered (owner, 11 Dec 2026)", () => {
  const sections = parseLesson(readFileSync("content/ddia-1e/ch01/lesson.md", "utf8"));
  const terms = loadTerms("ddia-1e", 1);
  const scenarios = chapterScenarios("ddia-1e", 1);
  const tries = [{ id: "t1", title: "A try", minutes: 5, href: "/practice/t1" }];
  const ids = sections.flatMap((s) => s.steps.map((x) => x.id));
  const props = { sections, terms, scenarios };
  // Find two lesson steps in a row that offer at least one chip.
  const offered = (id: string) => { const { container, unmount } = render(<PracticeChip stepId={id} {...props} tries={tries} />); const n = container.querySelectorAll("a").length; unmount(); return n; };
  const k = ids.findIndex((id, j) => j > 0 && offered(id) > 0 && offered(ids[j - 1]) > 0);
  expect(k).toBeGreaterThan(0);
  const { container } = render(<PracticeChip stepId={ids[k]} {...props} tries={tries} before={{ stepId: ids[k - 1], tries }} />);
  expect([...container.querySelectorAll("a")].map((a) => a.textContent)).not.toContain("Try it: A try · 5 min");
});
