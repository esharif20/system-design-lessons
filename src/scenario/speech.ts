// Browser speech-to-text (Web Speech API). Chrome and Safari expose it, Firefox does not. No model
// call, no server route, no cost: the browser's own speech service does the work.
type Alt = { transcript: string };
type Result = { isFinal: boolean; 0: Alt };
export type RecognitionEvent = { resultIndex: number; results: ArrayLike<Result> };
export interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
export type RecognitionCtor = new () => Recognition;

export function recognitionCtor(win: Pick<Window, never> | object = globalThis): RecognitionCtor | null {
  const w = win as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

// Appends spoken text to what is already in the box, with one space between.
export const appendSpoken = (current: string, spoken: string, max: number) => {
  const add = spoken.trim();
  if (!add) return current;
  return `${current}${current && !/\s$/.test(current) ? " " : ""}${add}`.slice(0, max);
};

export const SPEECH_NOTE = "Dictation uses your browser's speech service, which may process your audio (Chrome sends it to Google). Nothing is sent to us, and grading reads only the text.";
