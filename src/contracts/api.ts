// HTTP contract between the pages (UI lane) and app/api (lane C). JSON bodies; errors are
// { error: ErrorCode, message } with the status below.
import { z } from "zod";
import { DesignGraph } from "./graph";
import { DataModel, type OpCounts, type ReviewSignal } from "./scenario";
import { Prediction } from "./sim";

export const ERROR_STATUS = {
  bad_request: 400,
  auth_required: 401,
  owner_only: 403,
  not_found: 404,
  too_early: 409, // asked before its step: follow-ups before Clarify is over
  daily_limit: 429, // this person's AI sessions for today are used up
  global_cap: 429, // the global daily AI spend cap is reached
  budget_exhausted: 503, // 100% of the monthly budget: AI is off for everyone but the owner
  upstream_error: 502,
  internal: 500, // unexpected server error; the body carries no detail
} as const;
export type ErrorCode = keyof typeof ERROR_STATUS;
export type ApiError = { error: ErrorCode; message: string };

// Scenario ids are "<book>.<chapter>.<slug>", e.g. "ddia-1e.1.home-timeline".
// POST /api/estimate (public, no model call)
export const EstimateRequest = z.object({ scenarioId: z.string(), values: z.record(z.string(), z.number()) });
// The bands stay hidden: only whether each figure is in its band, or too low or too high.
export type EstimateResponse = { results: { id: string; verdict: "ok" | "too_low" | "too_high" }[] };

// POST /api/session (signed in): starts an AI session, counted against the per-person daily limit
export const SessionRequest = z.object({ scenarioId: z.string() });
export type SessionResponse = { sessionId: string; remainingToday: number };

// POST /api/clarify (signed in, session): answered only from the hidden fact sheet
export const ClarifyRequest = z.object({ sessionId: z.string(), question: z.string().min(1).max(500) });
export type ClarifyResponse = { answer: string; factIds: string[] };

// POST /api/submit (signed in, session): the attempt; the reviewer gives no answers before this
export const SubmitRequest = z.object({
  sessionId: z.string(),
  graph: DesignGraph,
  notesMd: z.string().max(4000), // overall reasoning
  componentNotes: z.record(z.string(), z.string().max(1000)).default({}), // by graph node id: the drill-in note
  estimates: z.record(z.string(), z.number()),
  dataModel: DataModel.optional(), // scenarios graded by model (ADR 0009): the learner's data model
  predictions: z.array(Prediction).max(40).default([]), // GH-58: their guesses before runs, for the reviewer
});

// POST /api/review (signed in, submitted session): one reviewer turn, streamed as an AI SDK UI
// message stream. Tools: read_canvas, run_simulation, get_fact.
export const ReviewRequest = z.object({ sessionId: z.string(), message: z.string().min(1).max(2000) });

// POST /api/grade (signed in, submitted session)
export const GradeRequest = z.object({ sessionId: z.string() });
// Two gradings. `code` is the structure grade: computed from the graph and the simulator, no model.
// `rubric` is the details-and-reasoning grade from the Gemini grader, over notesMd and componentNotes;
// a check with `component` set is shown beside that component on the whiteboard.
export type GradeResponse = {
  code: {
    estimates: { id: string; pass: boolean }[];
    invariantsPassed: number;
    invariantsTotal: number;
    factsAsked: number;
    factsThatMatter: number;
    references?: { id: string; youBeatShare: number }[]; // share of Monte Carlo runs where your p99 beats it; set once src/sim replaces the stub
    // Scenarios graded by model (ADR 0009): the counts of the learner's data model per workload
    // operation, where it departs from the domain, and each requirement, marked by code from the
    // counts or by the AI grader. Reference counts are worked out in the page from public data.
    model?: {
      counts: OpCounts[];
      gaps: string[];
      requirements: { id: string; check: string; pass: boolean; by: "code" | "ai"; critique?: string }[];
    };
  };
  rubric: { id: string; pass: boolean; critique: string; component?: string; signal?: ReviewSignal; by?: "code"; bar?: string }[]; // by = marked by code, no model; bar = what a pass looks like at the learner's level (GH-105); component = graph node id; signal copied from the hidden rubric after grading
  validated: false; // grades are unvalidated until the first calibration run (ADR 0005)
};

// GET /api/me
export type MeResponse = { signedIn: boolean; owner: boolean; login?: string; remainingToday?: number };
