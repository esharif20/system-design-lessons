import { traceRun, type TraceRequest } from "./traceRun";

self.onmessage = (e: MessageEvent<TraceRequest>) => self.postMessage(traceRun(e.data));
