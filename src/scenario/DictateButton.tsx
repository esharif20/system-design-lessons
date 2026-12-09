"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { appendSpoken, recognitionCtor, SPEECH_NOTE, type Recognition } from "./speech";

const noop = () => () => {};

// Hold to talk. Finished phrases land in the same editable box; the button is absent where the
// browser has no speech recognition.
export function DictateButton({ value, onChange, max, label }: { value: string; onChange: (t: string) => void; max: number; label: string }) {
  const supported = useSyncExternalStore(noop, () => recognitionCtor() !== null, () => false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const latest = useRef({ value, onChange, max });
  latest.current = { value, onChange, max };

  useEffect(() => () => rec.current?.abort(), []);
  if (!supported) return null;

  function start() {
    const Ctor = recognitionCtor();
    if (!Ctor || rec.current) return;
    const r = new Ctor();
    r.continuous = true;
    r.interimResults = false;
    r.lang = navigator.language || "en-GB";
    r.onresult = (e) => {
      let spoken = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) spoken += e.results[i][0].transcript + " ";
      const l = latest.current;
      if (spoken) l.onChange(appendSpoken(l.value, spoken, l.max));
    };
    r.onerror = (e) => setProblem(e.error === "not-allowed" ? "Microphone access was blocked." : "Dictation stopped. Type instead, or try again.");
    r.onend = () => { rec.current = null; setListening(false); };
    rec.current = r;
    setProblem(null);
    setListening(true);
    r.start();
  }
  const stop = () => rec.current?.stop();

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        aria-label={`Hold to dictate ${label}`}
        aria-pressed={listening}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(); }}
        onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stop(); }}
        className={`flex items-center gap-1.5 border px-2 py-1 text-xs ${listening ? "border-red-600 bg-red-50 text-red-700" : "border-neutral-300 hover:border-[#004add]"}`}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
        {listening ? "Listening" : "Hold to talk"}
      </button>
      <span className="max-w-64 text-right text-[11px] leading-snug text-neutral-500">{SPEECH_NOTE}</span>
      {problem && <span role="status" className="text-[11px] text-red-700">{problem}</span>}
    </span>
  );
}
