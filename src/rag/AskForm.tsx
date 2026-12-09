"use client";
// The Ask the book form: question in, a cited answer out. Citations are numbered by passage;
// clicking one shows that passage with its section and PDF pages (owner only, so pages may show).
import { useState } from "react";
import type { AskResponse } from "./ask";

type State = { status: "idle" | "asking" } | { status: "done"; answer: AskResponse } | { status: "error"; message: string };

export function AskForm({ book = "ddia-1e" }: { book?: string }) {
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<State>({ status: "idle" });
  const [open, setOpen] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim()) return;
    setState({ status: "asking" });
    setOpen(null);
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, book }) });
      const body = await res.json();
      setState(res.ok ? { status: "done", answer: body as AskResponse } : { status: "error", message: body.message ?? "Something went wrong." });
    } catch {
      setState({ status: "error", message: "The request failed. Check your connection and try again." });
    }
  }

  const answer = state.status === "done" ? state.answer : null;
  const number = new Map(answer?.hits.map((h, i) => [h.id, i + 1]));
  const hit = answer?.hits.find((h) => h.id === open);

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="ask-question" className="block text-sm font-medium text-neutral-800">
          Question
        </label>
        <textarea
          id="ask-question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={500}
          rows={3}
          className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-[15px] text-neutral-900 focus:border-neutral-500 focus:outline-none"
          placeholder="How did Twitter deliver home timelines?"
        />
        <button
          type="submit"
          disabled={state.status === "asking"}
          className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {state.status === "asking" ? "Asking…" : "Ask"}
        </button>
      </form>

      {state.status === "error" && <p role="alert" className="text-[15px] text-red-700">{state.message}</p>}

      {answer?.notInBook && <p className="text-[15px] text-neutral-700">Not in the book: the retrieved passages don&apos;t answer this.</p>}

      {answer && !answer.notInBook && (
        <div className="rounded-xl bg-white p-5 shadow-sm">
          <p className="text-[15px] leading-7 text-neutral-900">
            {answer.sentences.map((s, i) => (
              <span key={i}>
                {s.text}
                {s.cites.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setOpen(open === id ? null : id)}
                    aria-expanded={open === id}
                    className="ml-0.5 align-super text-xs font-medium text-blue-700 hover:underline"
                  >
                    [{number.get(id)}]
                  </button>
                ))}{" "}
              </span>
            ))}
          </p>
          {hit && (
            <blockquote className="mt-4 border-l-2 border-neutral-300 pl-4">
              <p className="text-xs font-medium uppercase tracking-wide text-neutral-500">
                [{number.get(hit.id)}] Ch. {hit.chapter}, {hit.section}, PDF {hit.pageStart === hit.pageEnd ? `p. ${hit.pageStart}` : `pp. ${hit.pageStart}-${hit.pageEnd}`}
              </p>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-neutral-800">{hit.text}</p>
            </blockquote>
          )}
        </div>
      )}
    </div>
  );
}
