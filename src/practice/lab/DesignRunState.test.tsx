// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { runForReal } from "@/src/labs/design/run";
import { DEAD, STALLED, useDesignRun } from "./DesignRunState";

const g = DesignGraph.parse({
  version: 1,
  nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "db", type: "database", profile: "generic" }],
  edges: [{ id: "e", from: "c", to: "db" }],
});
const tc = TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps: 50, durationS: 5, operations: [{ name: "get", share: 1, kind: "read" }] } });

// A stand-in Worker: `mode` says how it behaves. Like a real one, a terminated Worker drops what it is sent.
let mode: "reply" | "silent" | "error" | "crash" = "reply";
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  dead = false;
  terminate() { this.dead = true; }
  postMessage(data: { id: number; graph: DesignGraph; testCase: TestCase; seed: number; opts: object }) {
    setTimeout(() => {
      if (this.dead) return;
      if (mode === "silent") return;
      if (mode === "crash") return this.onerror?.({ preventDefault() {} } as ErrorEvent);
      if (mode === "error") return this.onmessage?.({ data: { id: data.id, error: "boom" } } as MessageEvent);
      this.onmessage?.({ data: { id: data.id, progress: 0.5 } } as MessageEvent);
      this.onmessage?.({ data: { id: data.id, run: runForReal(data.graph, data.testCase, data.seed, { requests: 2000 }), ms: 1 } } as MessageEvent);
    }, 5);
  }
}
afterEach(() => vi.unstubAllGlobals());

const begin = (stallMs = 200) => {
  vi.stubGlobal("Worker", FakeWorker);
  // Started on mount, as the panel does, under React's replayed mount (RTL's reactStrictMode).
  const h = renderHook(() => {
    const r = useDesignRun(stallMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => r.start(g, tc, 1, {}), []);
    return r;
  }, { reactStrictMode: true });
  return h;
};

it("resolves under React's dev double mount (a terminated Worker is never reused)", async () => {
  mode = "reply";
  const h = begin();
  await waitFor(() => expect(h.result.current.state.status).toBe("done"), { timeout: 2000 });
  expect(h.result.current.run!.nodes).toHaveLength(2);
});

it("errors in plain words when the Worker never answers, and retries", async () => {
  mode = "silent";
  const h = begin(100);
  await waitFor(() => expect(h.result.current.state).toEqual({ status: "error", message: STALLED }), { timeout: 2000 });
  mode = "reply";
  act(() => h.result.current.retry());
  await waitFor(() => expect(h.result.current.state.status).toBe("done"), { timeout: 2000 });
});

it("errors when the Worker posts an error or dies", async () => {
  mode = "error";
  const a = begin();
  await waitFor(() => expect(a.result.current.state).toEqual({ status: "error", message: "The run failed: boom" }), { timeout: 2000 });
  mode = "crash";
  const b = begin();
  await waitFor(() => expect(b.result.current.state).toEqual({ status: "error", message: DEAD }), { timeout: 2000 });
});
