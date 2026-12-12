// The one typed client the scenario screen uses for /api. Every call returns data or throws a
// ScenarioApiError carrying the contract's error code, so screens can show a plain message per code.
import type {
  ClarifyResponse,
  ErrorCode,
  EstimateResponse,
  GradeResponse,
  SessionResponse,
  SubmitRequest,
} from "@/src/contracts";
import type { z } from "zod";
import type { PublicReference } from "@/src/content/public";
import type { FollowUpsResponse, MissedResponse } from "@/src/review/followUps";
import type { DataModel, DesignGraph } from "@/src/contracts";

export class ScenarioApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ScenarioApiError";
  }
}

const KNOWN: ReadonlySet<string> = new Set([
  "bad_request",
  "auth_required",
  "owner_only",
  "not_found",
  "daily_limit",
  "global_cap",
  "budget_exhausted",
  "upstream_error",
  "internal",
]);

type Fetch = typeof fetch;

async function call<T>(f: Fetch, path: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await f(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    // Offline or the server is unreachable: no status to read.
    throw new ScenarioApiError("upstream_error", "Could not reach the server. Check your connection and try again.", 0);
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const e = json as { error?: string; message?: string } | null;
    const code = e?.error && KNOWN.has(e.error) ? (e.error as ErrorCode) : "internal";
    throw new ScenarioApiError(code, e?.message ?? "Something went wrong.", res.status);
  }
  return json as T;
}

export function createScenarioApi(f: Fetch = (...a) => fetch(...a)) {
  return {
    estimate: (scenarioId: string, values: Record<string, number>) =>
      call<EstimateResponse>(f, "/api/estimate", { scenarioId, values }),
    startSession: (scenarioId: string) => call<SessionResponse>(f, "/api/session", { scenarioId }),
    clarify: (sessionId: string, question: string) => call<ClarifyResponse>(f, "/api/clarify", { sessionId, question }),
    // GH-87: after Clarify, the facts that matter never asked; in Reason, the interviewer's questions.
    missed: (sessionId: string) => call<MissedResponse>(f, "/api/clarify/missed", { sessionId }),
    followUps: (sessionId: string, design: { graph?: DesignGraph; model?: DataModel }) => call<FollowUpsResponse>(f, "/api/followups", { sessionId, ...design }),
    submit: (body: z.input<typeof SubmitRequest>) => call<{ submitted: true }>(f, "/api/submit", body),
    grade: (sessionId: string) => call<GradeResponse>(f, "/api/grade", { sessionId }),
    // Names and explanations of the references. Signed out: no session. With one, the server checks it was submitted.
    reveal: (scenarioId: string, sessionId?: string) => {
      // A slice's id is "slice.<product>.<slice>.<level>[@seed]": the level and seed stay in the last part.
      const [book, chapter, ...slug] = scenarioId.split(".");
      return call<{ references: PublicReference[] }>(f, `/books/${book}/${chapter}/${slug.join(".")}/reveal`, { sessionId });
    },
  };
}
export type ScenarioApi = ReturnType<typeof createScenarioApi>;

// What to tell the person for each failure. Plain, no blame, and says what still works.
export function describeError(e: unknown): { title: string; body: string; signIn?: boolean } {
  const code = e instanceof ScenarioApiError ? e.code : "internal";
  switch (code) {
    case "auth_required":
      return { title: "Sign in to use the AI parts", body: "Estimates, the brief and the whiteboard work without an account. Questions to the client and the reviewer need a GitHub sign-in.", signIn: true };
    case "owner_only":
      return { title: "AI review is open to the site owner only for now", body: "You can still run your design and compare it with the reference designs. There is no AI review or grade." };
    case "daily_limit":
      return { title: "You have used today's AI sessions", body: "The limit resets tomorrow. You can still draw, run and compare designs." };
    case "global_cap":
      return { title: "AI is paused for today", body: "The site's daily AI spend cap has been reached. It resets tomorrow; everything else still works." };
    case "budget_exhausted":
      return { title: "AI is switched off this month", body: "The monthly AI budget is used up. The brief, estimates and whiteboard still work." };
    case "upstream_error":
      return { title: "The AI service did not answer", body: e instanceof Error ? e.message : "Try again in a moment." };
    case "bad_request":
      return { title: "That did not go through", body: e instanceof Error ? e.message : "Check the input and try again." };
    default:
      return { title: "Something went wrong", body: "Try again. If it keeps happening, reload the page." };
  }
}
