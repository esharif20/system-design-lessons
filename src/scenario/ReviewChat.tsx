"use client";
import { useRef, useState } from "react";
import { ScenarioApiError } from "./api";
import { ErrorNotice } from "./Notice";
import { readReview, toolChip } from "./reviewStream";

type Turn = { role: "you" | "reviewer"; text: string; chips: string[] };

export function ReviewChat({ sessionId, fetchImpl }: { sessionId: string; fetchImpl?: typeof fetch }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const toolInputs = useRef(new Map<string, { name: string; input: unknown; at: number }>());

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = msg.trim();
    if (!text || busy) return;
    setMsg("");
    setBusy(true);
    setError(null);
    setTurns((t) => [...t, { role: "you", text, chips: [] }, { role: "reviewer", text: "", chips: [] }]);
    const patchLast = (f: (t: Turn) => Turn) => setTurns((all) => [...all.slice(0, -1), f(all[all.length - 1])]);
    try {
      const res = await (fetchImpl ?? fetch)("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, message: text }) });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
        throw new ScenarioApiError((j.error as never) ?? "internal", j.message ?? "The reviewer is unavailable.", res.status);
      }
      for await (const ev of readReview(res)) {
        if (ev.type === "text") patchLast((t) => ({ ...t, text: t.text + ev.delta }));
        else if (ev.type === "tool") {
          toolInputs.current.set(ev.id, { name: ev.name, input: ev.input, at: 0 });
          patchLast((t) => ({ ...t, chips: [...t.chips, toolChip(ev.name, ev.input)] }));
        } else if (ev.type === "tool_result") {
          const c = toolInputs.current.get(ev.id);
          if (c) patchLast((t) => ({ ...t, chips: t.chips.map((x) => (x === toolChip(c.name, c.input) ? toolChip(c.name, c.input, ev.output) : x)) }));
        } else if (ev.type === "error") throw new Error(ev.message);
      }
    } catch (err) {
      setError(err);
      setTurns((all) => (all.at(-1)?.role === "reviewer" && !all.at(-1)!.text && !all.at(-1)!.chips.length ? all.slice(0, -1) : all));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <ul className="flex-1 space-y-3 overflow-y-auto text-sm" aria-live="polite">
        {turns.length === 0 && <li className="text-neutral-600">The reviewer has read your design. Ask what it makes of the weakest part, or reply to its questions.</li>}
        {turns.map((t, i) => (
          <li key={i} className={t.role === "you" ? "text-right" : ""}>
            {t.chips.map((c, j) => <span key={j} className="mb-1 mr-1 inline-block border border-[#004add]/40 bg-[#004add]/5 px-2 py-0.5 font-mono text-[11px] text-[#004add]">{c}</span>)}
            {(t.text || t.role === "you") && <p className={`inline-block max-w-full whitespace-pre-wrap border px-3 py-2 text-left ${t.role === "you" ? "border-[#004add] bg-[#004add] text-white" : "border-neutral-300 bg-white"}`}>{t.text}</p>}
          </li>
        ))}
      </ul>
      {error !== null && <div className="my-2"><ErrorNotice error={error} /></div>}
      <form onSubmit={send} className="mt-2 flex gap-2">
        <input value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={2000} aria-label="Message to the reviewer" className="min-w-0 flex-1 border border-neutral-300 bg-white px-3 py-2 text-sm" />
        <button disabled={busy || !msg.trim()} className="bg-[#004add] px-3 py-2 text-sm text-white disabled:opacity-50">{busy ? "..." : "Send"}</button>
      </form>
    </div>
  );
}
