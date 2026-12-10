"use client";

// Predict, then reveal (GH-74). Before an answer the step's chips show "?", its numbers leave the
// stage and its packets hold still; the step panel asks one question. Answering (or Skip) reveals.
// Answers stay in localStorage per chapter, so a revisit shows the reveal. No server, no score.
import { useCallback, useEffect, useState } from "react";
import type { PredictSpec, StepState } from "./types";

export const predictKey = (chapter: string) => `sdl:predict:${chapter}`; // chapter: "ddia-1e/1"

export type Answers = Record<string, string>; // step key -> option id

function read(chapter: string): Answers {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(predictKey(chapter)) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Answers) : {};
  } catch {
    return {};
  }
}

// The chapter's stored answers, and session-only skips. Loaded after mount, so the server render and
// the first client render agree.
export function usePredictions(chapter: string) {
  const [answers, setAnswers] = useState<Answers>({});
  const [skipped, setSkipped] = useState<Set<string>>(() => new Set());
  useEffect(() => { setAnswers(read(chapter)); }, [chapter]);
  const write = useCallback((next: Answers) => {
    setAnswers(next);
    try { window.localStorage.setItem(predictKey(chapter), JSON.stringify(next)); } catch { /* private mode */ }
  }, [chapter]);
  const answer = useCallback((step: string, option: string) => write({ ...read(chapter), [step]: option }), [chapter, write]);
  const skip = useCallback((step: string) => setSkipped((s) => new Set(s).add(step)), []);
  const again = useCallback((step: string) => {
    const { [step]: _gone, ...rest } = read(chapter);
    write(rest);
    setSkipped((s) => { const n = new Set(s); n.delete(step); return n; });
  }, [chapter, write]);
  return { answers, skipped, answer, skip, again };
}

// The step before the reveal: chips read "?", and nothing on the stage gives a number or a busy level.
export function maskStep(step: StepState): StepState {
  return {
    ...step,
    chips: step.chips.map((c) => ({ ...c, value: "?", level: "ok" as const, changed: false })),
    util: {},
    down: undefined, // a faulted block would hint at the answer
    held: {},
    flags: [],
    tags: {},
    linkTags: undefined,
  };
}

export function PredictPanel({ predict, given, numbers, onAnswer, onSkip, onAgain }: {
  predict: PredictSpec; // `why` already filled
  given: string | null | undefined; // option id; null: skipped; undefined: not yet
  numbers: boolean; // `why` holds numbers from our model
  onAnswer: (id: string) => void;
  onSkip: () => void;
  onAgain: () => void;
}) {
  const right = predict.options.find((o) => o.id === predict.answer);
  if (given === undefined) {
    return (
      <div className="scn-predict" data-state="ask">
        <span className="scn-predict-label">Predict first</span>
        <p className="scn-predict-q" id="scn-predict-q">{predict.question}</p>
        <div className="scn-predict-options" role="group" aria-labelledby="scn-predict-q">
          {predict.options.map((o) => (
            <button key={o.id} type="button" className="scn-predict-option" onClick={() => onAnswer(o.id)}>{o.label}</button>
          ))}
        </div>
        <button type="button" className="scn-predict-skip" onClick={onSkip}>Skip</button>
      </div>
    );
  }
  const mine = predict.options.find((o) => o.id === given);
  const correct = given === predict.answer;
  return (
    <div className="scn-predict" data-state="reveal" data-correct={mine ? correct : undefined}>
      <span className="scn-predict-label">Your prediction</span>
      <p className="scn-predict-q">{predict.question}</p>
      {mine ? (
        <p className="scn-predict-said">
          <span className="scn-predict-mark" aria-hidden>{correct ? "✓" : "✗"}</span>
          You said “{mine.label}”. {correct ? "That matches the book." : <>The book says “{right?.label}”.</>}
        </p>
      ) : (
        <p className="scn-predict-said">The book’s answer: “{right?.label}”.</p>
      )}
      <p className="scn-predict-why">{predict.why}</p>
      <p className="scn-predict-src">
        Book: {predict.ref.section}
        {numbers && <span> · Numbers from our simulator and examples, not the book</span>}
      </p>
      <button type="button" className="scn-predict-skip" onClick={onAgain}>Ask me again</button>
    </div>
  );
}
