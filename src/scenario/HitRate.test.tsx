// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { GraphNode } from "@/src/contracts";
import { NodePanel } from "@/src/practice/workspace/NodePanel";
import { NodeSettings } from "./Inspector";

afterEach(cleanup);
const node = (type: GraphNode["type"], profile: string, params: Record<string, number> = {}): GraphNode => ({ id: "n", type, profile, params });
const hit = { rate: 0.9, why: "A few hot links take most clicks" };
const nothing = () => {};

it.each([
  ["the drill's panel", (n: GraphNode) => <NodePanel node={n} hit={hit} label="Box" onProfile={nothing} onParam={nothing} />],
  ["the scenario's panel", (n: GraphNode) => <NodeSettings node={n} hit={hit} onProfile={nothing} onParam={nothing} />],
])("%s shows the hit rate with its reason, and types neither that nor a named profile's time", (_name, panel) => {
  const { rerender } = render(panel(node("cache", "redis")));
  expect(screen.getByText("A few hot links take most clicks: about 90% of reads hit.")).toBeTruthy();
  expect(screen.queryByLabelText(/^Hit rate/)).toBeNull();
  expect(screen.queryByLabelText(/^Mean service time/)).toBeNull();
  rerender(panel(node("app_server", "go", { serviceMs: 0.5 })));
  expect(screen.queryByText("Hit rate")).toBeNull();
  expect(screen.queryByLabelText(/^Mean service time/)).toBeNull();
  rerender(panel(node("app_server", "generic")));
  expect(screen.getByLabelText(/^Mean service time/)).toBeTruthy();
});
