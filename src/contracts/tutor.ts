// HTTP contract for the practice tutor (GH-67): a hint ladder and explain-back on /practice/<id>.
// Signed in, inside an AI session started for the problem; every model call goes through the ledger.
import { z } from "zod";
import { DesignGraph } from "./graph";

// POST /api/tutor/start: one attempt at a problem, counted against the per-person daily sessions.
export const TutorStartRequest = z.object({ problemId: z.string().min(1) });
export type TutorStartResponse = { sessionId: string; remainingToday: number };

// The learner's current design: a graph for simulator problems, a data model for count problems
// (validated against the problem's domain on the server).
export const TutorDesign = z.union([z.object({ graph: DesignGraph }), z.object({ model: z.unknown() })]);

// POST /api/tutor: the next hint. The server sets the rung, never the model or the page: one more than
// the hints given so far, capped by a ceiling of the distinct designs the server has run for this
// attempt (each hint and explain request carries one) plus one per two minutes, at most 4. Rung 5
// (the reference approach) needs `showMe`. At most TUTOR_LIMITS.hintsPerAttempt hints per session.
export const TutorHintRequest = z.object({
  sessionId: z.string(),
  problemId: z.string(),
  design: TutorDesign,
  values: z.record(z.string(), z.number()).optional(), // the variant's params, if not the defaults
  showMe: z.boolean().default(false),
});
export type TutorHintRequest = z.infer<typeof TutorHintRequest>;
export const TUTOR_RUNGS = ["metric", "concept", "question", "partial", "reveal"] as const;
export type TutorHintResponse = {
  rung: 1 | 2 | 3 | 4 | 5; // TUTOR_RUNGS[rung - 1]
  hintMd: string;
  cites: { book: string; chapter: number; section?: string }[]; // rung 5 only: the revealed approach's refs, without pages (publicRef)
  ceiling: number; // the highest rung open now, before "show me"
  hintsLeft: number;
};

// POST /api/tutor/explain: after a prediction that missed by more than 3 times, or after solving, the
// learner says why in one to three sentences. The server checks the trigger against the design it
// runs: "solved" needs a design that passes, "prediction_missed" the GH-58 guess, more than 3 times
// off the design's p99 (of `op`, else the worst operation). The answer marks each checklist point
// covered or not and gives one nudge, never a score. Until the attempt has a passing design or a
// "show me", a point not covered comes back with `point: null`, so the checklist cannot give the
// answer away before the hint ladder would.
export const TutorExplainRequest = z.object({
  sessionId: z.string(),
  problemId: z.string(),
  trigger: z.enum(["prediction_missed", "solved"]),
  design: TutorDesign,
  values: z.record(z.string(), z.number()).optional(),
  prediction: z.object({ op: z.string().optional(), p99Ms: z.number().positive() }).optional(),
  text: z.string().min(1).max(600),
});
export type TutorExplainRequest = z.infer<typeof TutorExplainRequest>;
export type TutorExplainResponse = { points: { point: string | null; covered: boolean }[]; nudgeMd: string };

export const TUTOR_LIMITS = { hintsPerAttempt: 6, explainsPerAttempt: 3, maxCeiling: 4, minutesPerRung: 2 } as const;
