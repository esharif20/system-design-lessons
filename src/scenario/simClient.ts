// Runs the simulator in a Web Worker so the page stays responsive, falling back to the main thread
// where Workers are missing. The worker (src/sim/worker.ts) answers each message with one result and
// no id, so requests are sent one at a time, in order.
import type { CompareResult, SimResult } from "@/src/contracts";
import { createHandler, type WorkerRequest, type WorkerResponse } from "@/src/sim/worker";

export type SimClient = { run<T extends SimResult | CompareResult>(req: WorkerRequest): Promise<T>; dispose(): void };

export function createSimClient(makeWorker?: () => Worker | null): SimClient {
  let worker: Worker | null = null;
  try {
    worker = makeWorker ? makeWorker() : null;
  } catch {
    worker = null;
  }
  const local = createHandler();
  let tail: Promise<unknown> = Promise.resolve();

  const ask = (req: WorkerRequest) =>
    new Promise<WorkerResponse>((ok, fail) => {
      if (!worker) return ok(local(req));
      worker.onmessage = (e: MessageEvent<WorkerResponse>) => ok(e.data);
      worker.onerror = () => fail(new Error("The simulator stopped unexpectedly."));
      worker.postMessage(req);
    });

  return {
    run<T extends SimResult | CompareResult>(req: WorkerRequest): Promise<T> {
      const job = tail.then(() => ask(req)).then((res) => {
        if ("error" in res) throw new Error(res.error);
        return res as T;
      });
      tail = job.catch(() => undefined);
      return job;
    },
    dispose: () => worker?.terminate(),
  };
}
