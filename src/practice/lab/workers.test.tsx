// @vitest-environment jsdom
// Every lab hook under React's dev double mount: a run started on mount must still answer. The
// unmount React fakes terminates the Worker; a hook that keeps the handle posts to a dead Worker and
// waits for ever (GH-92).
import { renderHook, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useCacheRun } from "./useCacheRun";
import { useLsmRun } from "./useLsmRun";
import { usePgRun } from "./usePgRun";
import { useQueueRun } from "./useQueueRun";

// Answers like each lab's Worker, by its script name; a terminated one drops everything, as a real one does.
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  dead = false;
  constructor(private url: URL | string) {}
  terminate() { this.dead = true; }
  postMessage(data: { id: number }) {
    const name = String(this.url);
    const reply = name.includes("cache")
      ? { id: data.id, trace: { result: { hitRate: 0.5, hits: 1, measured: 2, evictions: 0 }, windowHitRate: [], evictionsSoFar: [], strips: new Uint8Array() }, others: [], ms: 1 }
      : name.includes("pg")
        ? { id: data.id, type: "ready" }
        : { id: data.id, result: { fake: true } };
    setTimeout(() => { if (!this.dead) this.onmessage?.({ data: reply } as MessageEvent); }, 5);
  }
}
beforeEach(() => vi.stubGlobal("Worker", FakeWorker));
afterEach(() => vi.unstubAllGlobals());

// RTL's own option: a <StrictMode> wrapper alone does not replay the mount here.
function onMount<T>(hook: () => T, go: (h: T) => void) {
  return renderHook(() => {
    const h = hook();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => go(h), []);
    return h;
  }, { reactStrictMode: true });
}

it("cache lab answers a run started on mount", async () => {
  const h = onMount(() => useCacheRun(), (x) => x.start([{ policy: "lru", capacity: 10, keyspace: 100, skew: 1, requests: 100, seed: 1 }]));
  await waitFor(() => expect(h.result.current.state.status).toBe("done"), { timeout: 1000 });
});

it("LSM lab answers a run started on mount", async () => {
  const h = onMount(() => useLsmRun(), (x) => x.start({} as never, {} as never));
  await waitFor(() => expect(h.result.current.state.status).toBe("done"), { timeout: 1000 });
});

it("Postgres lab answers an open started on mount", async () => {
  const h = onMount(() => usePgRun(), (x) => x.open("t", 10));
  await waitFor(() => expect(h.result.current.state.status).toBe("ready"), { timeout: 1000 });
});

it("queue lab answers a run started on mount", async () => {
  const h = onMount(() => useQueueRun(), (x) => x.start({} as never, [], 1, 1));
  await waitFor(() => expect(h.result.current.run).not.toBeNull(), { timeout: 1000 });
});
