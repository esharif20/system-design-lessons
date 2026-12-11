"use client";
// Spike for GH-82: runs both labs and prints what they measured. Not linked from anywhere.
import { useState } from "react";
import type { CacheInput } from "@/src/labs/cache";
import type { CacheReply } from "@/src/labs/cache.worker";
import type { PgReply } from "@/src/labs/pg.worker";

const CACHE_RUNS: CacheInput[] = (["lru", "lfu", "fifo"] as const).flatMap((policy) =>
  [1_000, 10_000, 20_000].map((capacity) => ({ policy, capacity, keyspace: 100_000, skew: 1, requests: 1_000_000, seed: 1 })),
);

export default function LabsSpike() {
  const [cache, setCache] = useState("");
  const [pg, setPg] = useState("");

  function runCacheLab() {
    setCache("running");
    const w = new Worker(new URL("../../../src/labs/cache.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<CacheReply>) => {
      setCache(JSON.stringify(e.data));
      w.terminate();
    };
    w.onerror = () => setCache(JSON.stringify({ error: "The worker failed to load." }));
    w.postMessage(CACHE_RUNS);
  }

  function runPgLab() {
    setPg("loading");
    const started = performance.now();
    const w = new Worker(new URL("../../../src/labs/pg.worker.ts", import.meta.url), { type: "module" });
    let loadMs = 0;
    let coldMs = 0;
    w.onmessage = (e: MessageEvent<PgReply>) => {
      if (e.data.type === "ready") {
        loadMs = e.data.loadMs;
        coldMs = performance.now() - started; // click to a database that answers, worker script included
        return;
      }
      setPg(JSON.stringify({ ...e.data, loadMs, coldMs }));
      w.terminate();
    };
    w.onerror = () => setPg(JSON.stringify({ error: "The worker failed to load." }));
    w.postMessage("run");
  }

  return (
    <main style={{ padding: 16 }}>
      <h1>Labs spike</h1>
      <button type="button" onClick={runCacheLab}>
        Run the cache lab
      </button>
      <pre data-testid="cache" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
        {cache}
      </pre>
      <button type="button" onClick={runPgLab}>
        Run the Postgres lab
      </button>
      <pre data-testid="pg" style={{ whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
        {pg}
      </pre>
    </main>
  );
}
