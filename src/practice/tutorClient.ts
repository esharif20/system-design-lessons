"use client";
// The tutor routes (GH-67), and one tutor session per attempt shared by "I'm stuck" and explain-back.
// The session starts on first use, so a visit that never asks for help never touches the AI budget.
import { createContext, createElement, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { ScenarioApiError, describeError } from "@/src/scenario/api";
import type { ErrorCode } from "@/src/contracts";
import type { TutorExplainRequest, TutorExplainResponse, TutorHintRequest, TutorHintResponse, TutorStartResponse } from "./tutorTypes";

type Fetch = typeof fetch;

async function post<T>(f: Fetch, path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await f(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new ScenarioApiError("upstream_error", "Could not reach the server. Check your connection and try again.", 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    const e = json as { error?: ErrorCode; message?: string } | null;
    throw new ScenarioApiError(e?.error ?? "internal", e?.message ?? "Something went wrong.", res.status);
  }
  return json as T;
}

export function createTutorApi(f: Fetch = (...a) => fetch(...a)) {
  return {
    start: (problemId: string) => post<TutorStartResponse>(f, "/api/tutor/start", { problemId }),
    hint: (body: TutorHintRequest) => post<TutorHintResponse>(f, "/api/tutor", body),
    explain: (body: TutorExplainRequest) => post<TutorExplainResponse>(f, "/api/tutor/explain", body),
  };
}
export type TutorApi = ReturnType<typeof createTutorApi>;

// What a blocked tutor says, in the tutor's own terms. Sign-in and access are the two that matter.
export function tutorBlocked(e: unknown): { title: string; body: string; signIn?: boolean } {
  const code = e instanceof ScenarioApiError ? e.code : "internal";
  if (code === "auth_required") return { title: "The tutor needs a sign-in", body: "Hints and explain-back use AI, so they need a GitHub sign-in. Everything else on this page works without one.", signIn: true };
  if (code === "owner_only") return { title: "The tutor is not open to this account yet", body: "Hints and explain-back are open to the site owner only for now. You can still run your design and read the approaches." };
  return describeError(e);
}

export type TutorSession = {
  api: TutorApi;
  ensure: () => Promise<string>; // the session id, started on first call
  remainingToday: number | null;
};

export function useTutorSession(problemId: string, api: TutorApi): TutorSession {
  const pending = useRef<Promise<string> | null>(null);
  const [remainingToday, setRemaining] = useState<number | null>(null);
  const ensure = useCallback(() => {
    pending.current ??= api.start(problemId).then(
      (r) => { setRemaining(r.remainingToday); return r.sessionId; },
      (e) => { pending.current = null; throw e; }, // a refusal can be retried after signing in
    );
    return pending.current;
  }, [api, problemId]);
  return { api, ensure, remainingToday };
}

// One session for the page, so a predict question and its fix board share it.
const Ctx = createContext<TutorSession | null>(null);
export function TutorProvider({ problemId, api, children }: { problemId: string; api?: TutorApi; children: ReactNode }) {
  const real = useMemo(() => api ?? createTutorApi(), [api]);
  return createElement(Ctx.Provider, { value: useTutorSession(problemId, real) }, children);
}
// Null outside a provider: the tutor is simply not offered there.
export const useTutor = () => useContext(Ctx);
