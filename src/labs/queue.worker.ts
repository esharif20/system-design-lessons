// Runs the queue lab off the page's thread.
import { runQueue, type QueueEvent, type QueueResult, type QueueSettings } from "./queue";

export type QueueRequest = { id: number; settings: QueueSettings; events: QueueEvent[]; seed: number; seconds: number };
export type QueueReply = { id: number; result: QueueResult } | { id: number; error: string };

self.onmessage = (e: MessageEvent<QueueRequest>) => {
  const { id, settings, events, seed, seconds } = e.data;
  try {
    self.postMessage({ id, result: runQueue(settings, events, seed, seconds) } satisfies QueueReply);
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : "The run failed." } satisfies QueueReply);
  }
};
