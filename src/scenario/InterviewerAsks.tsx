"use client";
// GH-87: the interviewer's follow-ups in Reason. Code picks them from this attempt's run or counts;
// they go into the notes as questions, so the answers sit under them and the grader reads both.
import { useEffect, useRef, useState } from "react";
import type { DataModel, DesignGraph } from "@/src/contracts";
import type { AskedFollowUp } from "./followUps";
import { ScenarioApiError, type ScenarioApi } from "./api";
import { NOTES_MAX } from "./ReasonPanel";

export const askedLine = (q: AskedFollowUp) => `**Interviewer:** ${q.text}`;

// Adds each question the notes do not already hold, at the end, with room to answer under it.
export function withQuestions(notes: string, qs: readonly AskedFollowUp[]): string {
  const add = qs.map(askedLine).filter((l) => !notes.includes(l));
  if (!add.length) return notes;
  const out = [notes.trimEnd(), ...add.map((l) => `${l}\n\n`)].filter(Boolean).join("\n\n");
  return out.slice(0, NOTES_MAX);
}

export function FollowUps({ api, ensureSession, design, notes, onNotes }: { api: ScenarioApi; ensureSession: () => Promise<string>; design: { graph?: DesignGraph; model?: DataModel }; notes: string; onNotes: (t: string) => void }) {
  const [qs, setQs] = useState<AskedFollowUp[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Asked once, on arriving at Reason, for the design as it stands.
  const [asked] = useState(design);
  // The caller's function may change every render; the request is made once.
  const session = useRef(ensureSession);
  useEffect(() => {
    let live = true;
    session.current()
      // Reason comes after Clarify, so a session that never showed the missed list (it started here)
      // ends Clarify now and asks again.
      .then((id) => api.followUps(id, asked).catch((e) => (e instanceof ScenarioApiError && e.code === "too_early" ? api.missed(id).then(() => api.followUps(id, asked)) : Promise.reject(e))))
      .then((r) => { if (!live) return; setQs(r.questions); })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [api, asked]);
  if (failed) return null;
  return (
    <section aria-labelledby="followups-h" className="mt-6 rounded-lg border border-grid-major bg-[#f3f5f9] p-4">
      <h3 id="followups-h" className="t-title">The interviewer asks</h3>
      {!qs ? <p className="t-ui mt-2 text-muted">Reading your design</p> : (
        <>
          <ol className="mt-2 grid list-decimal gap-2 ps-5">
            {qs.map((q) => <li key={q.id} className="t-ui">{q.text}</li>)}
          </ol>
          <button type="button" onClick={() => onNotes(withQuestions(notes, qs))} disabled={qs.every((q) => notes.includes(askedLine(q)))} className="mt-3 min-h-11 rounded-lg border border-ink px-4 text-sm font-medium transition-colors duration-150 hover:bg-paper disabled:border-grid-major disabled:text-muted motion-reduce:transition-none">
            {qs.every((q) => notes.includes(askedLine(q))) ? "In your notes" : "Answer in my notes"}
          </button>
          <p className="t-caption mt-1">Each question goes into your notes with room under it; the grade reads your answers there.</p>
        </>
      )}
    </section>
  );
}
