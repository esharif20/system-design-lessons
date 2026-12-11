// Runs the LSM lab off the page's thread.
import { runLsm, type LsmConfig, type LsmResult, type LsmWorkload } from "./lsm";

export type LsmRequest = { id: number; config: LsmConfig; workload: LsmWorkload; points: number };
export type LsmReply = { id: number; result: LsmResult } | { id: number; error: string };

self.onmessage = (e: MessageEvent<LsmRequest>) => {
  const { id, config, workload, points } = e.data;
  try {
    self.postMessage({ id, result: runLsm(config, workload, points) } satisfies LsmReply);
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : "The run failed." } satisfies LsmReply);
  }
};
