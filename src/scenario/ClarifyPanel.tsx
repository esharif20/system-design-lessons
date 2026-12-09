"use client";
import { useState } from "react";
import type { ScenarioApi } from "./api";
import { ErrorNotice } from "./Notice";

type Msg = { q: string; a: string };

export function ClarifyPanel({ api, scenarioId, sessionId, onSession }: { api: ScenarioApi; scenarioId: string; sessionId: string | null; onSession: (id: string, remaining: number) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (!question || busy) return;
    setBusy(true);
    setError(null);
    try {
      let id = sessionId;
      if (!id) {
        const s = await api.startSession(scenarioId);
        id = s.sessionId;
        onSession(s.sessionId, s.remainingToday);
      }
      const r = await api.clarify(id, question);
      setMsgs((m) => [...m, { q: question, a: r.answer }]);
      setQ("");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">Ask the client</h2>
      <p className="mt-1 text-sm text-neutral-600">Questions are answered from the client's fact sheet only. Good questions are worth marks; there is no penalty for asking.</p>
      <ul className="mt-4 space-y-3" aria-live="polite">
        {msgs.map((m, i) => (
          <li key={i} className="text-sm">
            <p className="font-medium">{m.q}</p>
            <p className="mt-1 border-l-2 border-[#004add] pl-3">{m.a}</p>
          </li>
        ))}
      </ul>
      <form onSubmit={ask} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask about the load, the data…" aria-label="Your question" className="min-h-11 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base" />
        <button disabled={busy || !q.trim()} className="min-h-11 rounded-lg bg-[#004add] px-4 py-2 text-white disabled:opacity-50">{busy ? "Asking" : "Ask"}</button>
      </form>
      {error !== null && <div className="mt-3"><ErrorNotice error={error} /></div>}
    </div>
  );
}
