"use client";
// Asks question.worker.ts and waits for the answer; only the latest question's answer is kept.
import { useEffect, useRef } from "react";
import type { PredictAnswer, QuestionRequest, QuestionResponse, SpotAnswer } from "./question.worker";

export type AskBody = QuestionRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;
export type Ask = {
  (req: Extract<AskBody, { kind: "predict" }>): Promise<PredictAnswer>;
  (req: Extract<AskBody, { kind: "spot" }>): Promise<SpotAnswer>;
};

export function useAsk(): Ask {
  const worker = useRef<Worker | null>(null);
  const n = useRef(0);
  useEffect(() => () => worker.current?.terminate(), []);
  return ((req: AskBody) =>
    new Promise<unknown>((resolve, reject) => {
      worker.current ??= new Worker(new URL("./question.worker.ts", import.meta.url), { type: "module" });
      const id = ++n.current;
      worker.current.onmessage = (e: MessageEvent<QuestionResponse>) => {
        if (e.data.id !== n.current) return;
        if ("error" in e.data) return reject(new Error(e.data.error));
        resolve(e.data.predict ?? e.data.spot);
      };
      worker.current.onerror = () => {
        worker.current?.terminate();
        worker.current = null;
        reject(new Error("The run failed. Reload the page and try again."));
      };
      worker.current.postMessage({ ...req, id } as QuestionRequest);
    })) as Ask;
}
